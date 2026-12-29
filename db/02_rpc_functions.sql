-- ==========================================
-- FUNCIONES RPC Y TRIGGERS
-- ==========================================

-- Function: obtener_usuarios_rol
CREATE OR REPLACE FUNCTION public.obtener_usuarios_rol()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
AS $function$
  SELECT rol FROM public.usuarios WHERE auth_user_id = auth.uid();
$function$


-- Function: obtener_usuarios_id
CREATE OR REPLACE FUNCTION public.obtener_usuarios_id()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
AS $function$
  SELECT id FROM public.usuarios WHERE auth_user_id = auth.uid();
$function$


-- Function: rpc_desactivar_usuario
CREATE OR REPLACE FUNCTION public.rpc_desactivar_usuario(usuario_id_a_dar_de_baja uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
    v_auth_id uuid;
BEGIN
    -- 1. Obtener el ID de autenticación del usuario
    SELECT auth_user_id INTO v_auth_id FROM public.usuarios WHERE id = usuario_id_a_dar_de_baja;
    
    -- 2. Marcar al usuario como inactivo en la tabla pública
    UPDATE public.usuarios SET activo = false WHERE id = usuario_id_a_dar_de_baja;
    
    -- 3. Borrar completamente sus credenciales de acceso en Supabase Auth
    IF v_auth_id IS NOT NULL THEN
        DELETE FROM auth.users WHERE id = v_auth_id;
    END IF;
END;
$function$


-- Function: rpc_cambiar_contrasena_usuario
CREATE OR REPLACE FUNCTION public.rpc_cambiar_contrasena_usuario(
    p_usuario_id uuid,
    p_nueva_contrasena text
)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public, extensions, pg_temp
AS $function$
DECLARE
    v_auth_id uuid;
BEGIN
    -- 1. Verificar que quien ejecuta la función tenga rol de supervisor
    IF public.obtener_usuarios_rol() IS DISTINCT FROM 'supervisor' THEN
        RAISE EXCEPTION 'No autorizado: Solo supervisores pueden cambiar contraseñas';
    END IF;

    -- 2. Validar longitud mínima de contraseña (estándar de Supabase Auth: 6 caracteres)
    IF p_nueva_contrasena IS NULL OR char_length(trim(p_nueva_contrasena)) < 6 THEN
        RAISE EXCEPTION 'La contraseña debe tener al menos 6 caracteres';
    END IF;

    -- 3. Obtener el auth_user_id del usuario activo
    SELECT auth_user_id INTO v_auth_id
    FROM public.usuarios
    WHERE id = p_usuario_id AND activo = true;

    IF v_auth_id IS NULL THEN
        RAISE EXCEPTION 'El usuario no existe o no tiene cuenta de autenticación activa';
    END IF;

    -- 4. Actualizar la contraseña encriptada en Supabase Auth (bcrypt)
    UPDATE auth.users
    SET encrypted_password = extensions.crypt(p_nueva_contrasena, extensions.gen_salt('bf')),
        updated_at = now()
    WHERE id = v_auth_id;
END;
$function$



-- Function: rpc_registrar_merma
CREATE OR REPLACE FUNCTION public.rpc_registrar_merma(payload_merma jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
    v_merma_id UUID;
    v_tipo TEXT;
    v_ref_id TEXT;
    v_cantidad INTEGER;
    v_receta_id UUID;
    v_rm RECORD;
    v_mat RECORD;
BEGIN
    v_tipo := payload_merma->>'tipo';
    v_ref_id := payload_merma->>'referenciaId';
    v_cantidad := (payload_merma->>'cantidad')::INTEGER;

    -- 1. Insertar la merma directamente
    INSERT INTO mermas (fecha, tipo, material_id, materia_prima_id, receta_id, cantidad, operador_id, motivo)
    VALUES (
        (payload_merma->>'fecha')::DATE,
        v_tipo,
        CASE WHEN v_tipo = 'material' THEN v_ref_id ELSE NULL END,
        CASE WHEN v_tipo = 'materia_prima' THEN v_ref_id ELSE NULL END,
        CASE WHEN v_tipo = 'producto_terminado' THEN v_ref_id::UUID ELSE NULL END,
        v_cantidad,
        NULLIF(payload_merma->>'operadorId', '')::UUID,
        payload_merma->>'motivo'
    ) RETURNING id INTO v_merma_id;

    -- 2. Descontar stock atómicamente
    IF v_tipo = 'materia_prima' THEN
        UPDATE materia_prima 
        SET cantidad_total = GREATEST(0, COALESCE(cantidad_total, 0) - v_cantidad)
        WHERE id = v_ref_id;
        
    ELSIF v_tipo = 'material' THEN
        UPDATE materiales 
        SET cantidad = GREATEST(0, COALESCE(cantidad, 0) - v_cantidad)
        WHERE id = v_ref_id;
        
    ELSIF v_tipo = 'producto_terminado' THEN
        v_receta_id := v_ref_id::UUID;
        
        -- Descontar materia prima
        FOR v_rm IN SELECT materia_prima_id, cantidad FROM receta_materia_prima WHERE receta_id = v_receta_id LOOP
            UPDATE materia_prima 
            SET cantidad_total = GREATEST(0, COALESCE(cantidad_total, 0) - (v_rm.cantidad * v_cantidad))
            WHERE id = v_rm.materia_prima_id::TEXT;
        END LOOP;
        
        -- Descontar materiales
        FOR v_mat IN SELECT material_id, cantidad FROM receta_materiales WHERE receta_id = v_receta_id LOOP
            UPDATE materiales 
            SET cantidad = GREATEST(0, COALESCE(cantidad, 0) - (v_mat.cantidad * v_cantidad))
            WHERE id = v_mat.material_id::TEXT;
        END LOOP;
    END IF;

    RETURN jsonb_build_object('success', true, 'merma_id', v_merma_id);
EXCEPTION WHEN OTHERS THEN
    RAISE;
END;
$function$


-- Function: rpc_sincronizar_pedidos
CREATE OR REPLACE FUNCTION public.rpc_sincronizar_pedidos(payload_pedidos jsonb, payload_detalles jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
    v_pedido JSONB;
    v_detalle JSONB;
BEGIN
    -- 1. Upsert pedidos
    FOR v_pedido IN SELECT * FROM jsonb_array_elements(payload_pedidos)
    LOOP
        INSERT INTO pedidos (id, cliente_facturacion_id, cliente_envio_id, fecha_pedido, estado)
        VALUES (
            v_pedido->>'id',
            (v_pedido->>'cliente_facturacion_id')::UUID,
            NULLIF(v_pedido->>'cliente_envio_id', '')::UUID,
            (v_pedido->>'fecha_pedido')::DATE,
            v_pedido->>'estado'
        )
        ON CONFLICT (id) DO UPDATE SET
            cliente_facturacion_id = EXCLUDED.cliente_facturacion_id,
            cliente_envio_id = EXCLUDED.cliente_envio_id,
            fecha_pedido = EXCLUDED.fecha_pedido,
            estado = EXCLUDED.estado;
    END LOOP;

    -- 2. Eliminar detalles existentes para los pedidos del payload
    DELETE FROM pedido_detalles 
    WHERE pedido_id IN (
        SELECT value->>'id' FROM jsonb_array_elements(payload_pedidos)
    );

    -- 3. Insertar nuevos detalles
    FOR v_detalle IN SELECT * FROM jsonb_array_elements(payload_detalles)
    LOOP
        INSERT INTO pedido_detalles (pedido_id, receta_id, stems, cantidad, precio)
        VALUES (
            v_detalle->>'pedido_id',
            (v_detalle->>'receta_id')::UUID,
            (v_detalle->>'stems')::INTEGER,
            (v_detalle->>'cantidad')::INTEGER,
            (v_detalle->>'precio')::NUMERIC
        );
    END LOOP;

    RETURN jsonb_build_object('success', true);
EXCEPTION WHEN OTHERS THEN
    RAISE;
END;
$function$


-- Function: rpc_obtener_kpis_dashboard
DROP FUNCTION IF EXISTS public.rpc_obtener_kpis_dashboard(date);

CREATE OR REPLACE FUNCTION public.rpc_obtener_kpis_dashboard(
    p_fecha date,
    p_umbral_tallos integer DEFAULT 100,
    p_umbral_materiales integer DEFAULT 100
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public, pg_temp
AS $function$
DECLARE
    v_total_pedidos_stems INTEGER := 0;
    v_total_mermas_stems INTEGER := 0;
    v_total_procesado_stems INTEGER := 0;
    v_total_planificado_stems INTEGER := 0;
    v_pedidos_count INTEGER := 0;
    
    v_estado_pedidos JSONB;
    v_avance_operadores JSONB;
    v_mermas_motivos JSONB;
    v_top_mermas_insumos JSONB;
    v_alertas_stock JSONB := '[]'::jsonb;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'No autenticado';
    END IF;

    -- 1. totalPedidosStems & estadoPedidos & pedidos_count
    WITH pedidos_filtrados AS (
        SELECT p.id, p.estado, p.fecha_pedido, c.nombre AS cliente_facturacion,
            COALESCE(SUM(pd.stems), 0)::INTEGER AS total_stems
        FROM public.pedidos p
        LEFT JOIN public.clientes c ON c.id = p.cliente_facturacion_id
        LEFT JOIN public.pedido_detalles pd ON pd.pedido_id = p.id
        WHERE p.estado = 'Pendiente' 
           OR (p.fecha_completado = p_fecha AND p.estado = 'Completado')
           OR (p.fecha_pedido = p_fecha AND p.estado = 'Completado')
        GROUP BY p.id, p.estado, p.fecha_pedido, c.nombre
    )
    SELECT 
        COALESCE(SUM(total_stems), 0)::INTEGER,
        COUNT(*)::INTEGER,
        COALESCE(
            jsonb_agg(
                jsonb_build_object(
                    'id', id,
                    'clienteFacturacion', COALESCE(cliente_facturacion, 'Desconocido'),
                    'estado', CASE WHEN estado = 'Pendiente' AND fecha_pedido < p_fecha THEN 'Atrasado' ELSE estado END,
                    'stems', total_stems
                ) ORDER BY 
                    CASE 
                        WHEN (CASE WHEN estado = 'Pendiente' AND fecha_pedido < p_fecha THEN 'Atrasado' ELSE estado END) = 'Atrasado' THEN 0 
                        WHEN estado = 'Pendiente' THEN 1 
                        ELSE 2 
                    END
            ), 
            '[]'::jsonb
        )
    INTO v_total_pedidos_stems, v_pedidos_count, v_estado_pedidos
    FROM pedidos_filtrados;

    -- 2. totalMermasStems, mermasMotivos, topMermasInsumos
    -- Total mermas stems (tipo = materia_prima)
    SELECT COALESCE(SUM(cantidad), 0)::INTEGER INTO v_total_mermas_stems
    FROM public.mermas WHERE fecha = p_fecha AND tipo = 'materia_prima';

    -- mermasMotivos
    WITH motivos AS (
        SELECT COALESCE(motivo, 'Otro') as mot, SUM(cantidad) as cant
        FROM public.mermas WHERE fecha = p_fecha
        GROUP BY COALESCE(motivo, 'Otro')
    ), total_mermas AS (
        SELECT SUM(cant) as total FROM motivos
    )
    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'motivo', mot,
                'porcentaje', CASE WHEN t.total > 0 THEN ROUND((cant * 100.0) / t.total) ELSE 0 END
            ) ORDER BY cant DESC
        ),
        '[]'::jsonb
    ) INTO v_mermas_motivos
    FROM motivos CROSS JOIN total_mermas t;

    -- topMermasInsumos
    WITH insumos AS (
        SELECT 
            CASE 
                WHEN m.tipo = 'materia_prima' THEN COALESCE(mp.variedad, 'Flor Desconocida')
                WHEN m.tipo = 'material' THEN COALESCE(mat.nombre, 'Material Desconocido')
                WHEN m.tipo = 'producto_terminado' THEN COALESCE(r.nombre, 'Producto Desconocido')
            END AS nombre_insumo,
            SUM(m.cantidad) AS cant,
            CASE 
                WHEN m.tipo = 'materia_prima' THEN 'tallos'
                WHEN m.tipo = 'material' THEN 'unidades'
                WHEN m.tipo = 'producto_terminado' THEN 'ramos'
            END AS unidad
        FROM public.mermas m
        LEFT JOIN public.materia_prima mp ON mp.id = m.materia_prima_id
        LEFT JOIN public.materiales mat ON mat.id = m.material_id
        LEFT JOIN public.recetas r ON r.id = m.receta_id
        WHERE m.fecha = p_fecha
        GROUP BY nombre_insumo, unidad
    )
    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object('nombre', nombre_insumo, 'cantidad', cant, 'unidad', unidad)
            ORDER BY cant DESC
        ), '[]'::jsonb
    ) INTO v_top_mermas_insumos
    FROM (SELECT * FROM insumos ORDER BY cant DESC LIMIT 5) sub;

    -- 3. avanceOperadores y suma total de produccion y planificacion
    WITH plan_ops AS (
        SELECT p.operador_id, COALESCE(u.nombre, 'Operador') as nombre,
               COALESCE(SUM(pr.cantidad), 0) as planificado
        FROM public.planificaciones p
        LEFT JOIN public.usuarios u ON u.id = p.operador_id
        LEFT JOIN public.planificacion_recetas pr ON pr.planificacion_id = p.id
        WHERE p.fecha = p_fecha
        GROUP BY p.operador_id, u.nombre
    ), prod_ops AS (
        SELECT operador_id, COALESCE(SUM(total), 0) as producido
        FROM public.producciones
        WHERE fecha = p_fecha
        GROUP BY operador_id
    ), ops_list AS (
        SELECT 
            COALESCE(p.operador_id, pr.operador_id) as op_id,
            COALESCE(p.nombre, 'Operador Extra') as nombre,
            COALESCE(p.planificado, 0) as planificado,
            COALESCE(pr.producido, 0) as producido
        FROM plan_ops p
        FULL OUTER JOIN prod_ops pr ON pr.operador_id = p.operador_id
    )
    SELECT 
        COALESCE(
            jsonb_agg(
                jsonb_build_object(
                    'operadorId', op_id,
                    'nombre', nombre,
                    'planificado', planificado,
                    'producido', producido,
                    'porcentaje', CASE 
                                    WHEN planificado > 0 THEN LEAST(100, ROUND((producido * 100.0) / planificado))
                                    WHEN producido > 0 THEN 100
                                    ELSE 0 
                                  END
                )
            ), '[]'::jsonb
        ),
        COALESCE(SUM(producido), 0)::INTEGER,
        COALESCE(SUM(planificado), 0)::INTEGER
    INTO v_avance_operadores, v_total_procesado_stems, v_total_planificado_stems
    FROM ops_list;

    -- 4. Alertas Stock (descontando produccion_consumos del cierre del día para evitar falsos déficits)
    WITH demanda_bruta_mp AS (
        SELECT rmp.materia_prima_id as id, SUM(rmp.cantidad * pr.cantidad)::INTEGER as total_req
        FROM public.planificaciones p
        JOIN public.planificacion_recetas pr ON pr.planificacion_id = p.id
        JOIN public.receta_materia_prima rmp ON rmp.receta_id = pr.receta_id
        WHERE p.fecha = p_fecha
        GROUP BY rmp.materia_prima_id
    ), consumo_mp_hoy AS (
        SELECT pc.materia_prima_id as id, COALESCE(SUM(pc.cantidad_consumida), 0)::INTEGER as total_consumido
        FROM public.produccion_consumos pc
        JOIN public.producciones prd ON prd.id = pc.produccion_id
        WHERE prd.fecha = p_fecha AND pc.tipo = 'materia_prima' AND pc.materia_prima_id IS NOT NULL
        GROUP BY pc.materia_prima_id
    ), demanda_mp AS (
        SELECT d.id, GREATEST(0, d.total_req - COALESCE(c.total_consumido, 0))::INTEGER as total_req
        FROM demanda_bruta_mp d
        LEFT JOIN consumo_mp_hoy c ON c.id = d.id
    ), demanda_bruta_mat AS (
        SELECT rm.material_id as id, SUM(rm.cantidad * pr.cantidad)::INTEGER as total_req
        FROM public.planificaciones p
        JOIN public.planificacion_recetas pr ON pr.planificacion_id = p.id
        JOIN public.receta_materiales rm ON rm.receta_id = pr.receta_id
        WHERE p.fecha = p_fecha
        GROUP BY rm.material_id
    ), consumo_mat_hoy AS (
        SELECT pc.material_id as id, COALESCE(SUM(pc.cantidad_consumida), 0)::INTEGER as total_consumido
        FROM public.produccion_consumos pc
        JOIN public.producciones prd ON prd.id = pc.produccion_id
        WHERE prd.fecha = p_fecha AND pc.tipo = 'material' AND pc.material_id IS NOT NULL
        GROUP BY pc.material_id
    ), demanda_mat AS (
        SELECT d.id, GREATEST(0, d.total_req - COALESCE(c.total_consumido, 0))::INTEGER as total_req
        FROM demanda_bruta_mat d
        LEFT JOIN consumo_mat_hoy c ON c.id = d.id
    ), pre_alertas AS (
        SELECT jsonb_build_object(
            'tipo', 'error',
            'texto', 'Inventario insuficiente: se requieren ' || d.total_req || ' tallos de "' || COALESCE(mp.variedad, 'Desconocida') || '" para cubrir la planificación de hoy, pero solo hay ' || COALESCE(mp.cantidad_total, 0) || ' tallos en stock (déficit: ' || (d.total_req - COALESCE(mp.cantidad_total, 0)) || ' tallos).'
        ) as alerta
        FROM demanda_mp d
        LEFT JOIN public.materia_prima mp ON mp.id = d.id
        WHERE d.total_req > 0 AND COALESCE(mp.cantidad_total, 0) < d.total_req

        UNION ALL

        SELECT jsonb_build_object(
            'tipo', 'error',
            'texto', 'Inventario insuficiente: se requieren ' || d.total_req || ' unidades de "' || COALESCE(mat.nombre, 'Desconocido') || '" para cubrir la planificación de hoy, pero solo hay ' || COALESCE(mat.cantidad, 0) || ' unidades en stock (déficit: ' || (d.total_req - COALESCE(mat.cantidad, 0)) || ' unidades).'
        ) as alerta
        FROM demanda_mat d
        LEFT JOIN public.materiales mat ON mat.id = d.id
        WHERE d.total_req > 0 AND COALESCE(mat.cantidad, 0) < d.total_req

        UNION ALL

        SELECT jsonb_build_object(
            'tipo', 'warning',
            'texto', 'Alerta de stock: la variedad "' || variedad || '" se encuentra por debajo del umbral mínimo permitido (' || cantidad_total || ' tallos disponibles).'
        ) as alerta
        FROM public.materia_prima 
        WHERE cantidad_total < p_umbral_tallos
          AND id NOT IN (SELECT d.id FROM demanda_mp d LEFT JOIN public.materia_prima mp2 ON mp2.id = d.id WHERE d.total_req > 0 AND COALESCE(mp2.cantidad_total, 0) < d.total_req)

        UNION ALL

        SELECT jsonb_build_object(
            'tipo', 'warning',
            'texto', 'Alerta de stock: el material "' || nombre || '" se encuentra por debajo del umbral mínimo permitido (' || cantidad || ' unidades disponibles).'
        ) as alerta
        FROM public.materiales 
        WHERE cantidad < p_umbral_materiales
          AND id NOT IN (SELECT d.id FROM demanda_mat d LEFT JOIN public.materiales mat2 ON mat2.id = d.id WHERE d.total_req > 0 AND COALESCE(mat2.cantidad, 0) < d.total_req)
    )
    SELECT COALESCE(jsonb_agg(alerta), '[]'::jsonb) INTO v_alertas_stock FROM pre_alertas;

    IF v_estado_pedidos IS NULL THEN v_estado_pedidos := '[]'::jsonb; END IF;
    IF v_mermas_motivos IS NULL THEN v_mermas_motivos := '[]'::jsonb; END IF;
    IF v_top_mermas_insumos IS NULL THEN v_top_mermas_insumos := '[]'::jsonb; END IF;
    IF v_avance_operadores IS NULL THEN v_avance_operadores := '[]'::jsonb; END IF;
    IF v_alertas_stock IS NULL THEN v_alertas_stock := '[]'::jsonb; END IF;

    -- Return full payload
    RETURN jsonb_build_object(
        'kpis', jsonb_build_object(
            'totalProcesadoStems', v_total_procesado_stems,
            'totalPlanificadoStems', v_total_planificado_stems,
            'demandaStems', v_total_pedidos_stems,
            'demandaPedidosCount', v_pedidos_count,
            'totalAlertasStock', jsonb_array_length(v_alertas_stock),
            'totalPedidosStems', v_total_pedidos_stems,
            'totalMermasStems', v_total_mermas_stems
        ),
        'avanceOperadores', v_avance_operadores,
        'mermasMotivos', v_mermas_motivos,
        'topMermasInsumos', v_top_mermas_insumos,
        'alertasStock', v_alertas_stock,
        'estadoPedidos', v_estado_pedidos
    );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.rpc_obtener_kpis_dashboard(date, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_obtener_kpis_dashboard(date, integer, integer) TO authenticated;


-- Function: rpc_crear_planificacion_con_stock
CREATE OR REPLACE FUNCTION public.rpc_crear_planificacion_con_stock(
    p_fecha date,
    p_distribuciones jsonb,
    p_pedidos_ids text[] DEFAULT ARRAY[]::text[],
    p_nuevos_detalles jsonb DEFAULT '[]'::jsonb,
    p_operadores_pedidos jsonb DEFAULT '[]'::jsonb
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public, pg_temp
AS $function$
DECLARE
    v_faltantes jsonb := '[]'::jsonb;
    v_dup_operador text;
    v_dist jsonb;
    v_plan_id uuid;
    v_count integer := 0;
BEGIN
    IF auth.uid() IS NULL OR public.obtener_usuarios_rol() IS DISTINCT FROM 'supervisor' THEN
        RAISE EXCEPTION 'No autorizado: Solo supervisores pueden crear planificaciones';
    END IF;

    IF p_distribuciones IS NULL OR jsonb_typeof(p_distribuciones) <> 'array' OR jsonb_array_length(p_distribuciones) = 0 THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'SIN_DISTRIBUCIONES',
            'error', 'No se enviaron distribuciones para guardar.'
        );
    END IF;

    SELECT COALESCE(u.nombre, 'Operador')
    INTO v_dup_operador
    FROM jsonb_array_elements(p_distribuciones) AS dist
    JOIN public.planificaciones pl
      ON pl.operador_id = (dist->>'operadorId')::uuid
     AND pl.fecha = p_fecha
    LEFT JOIN public.usuarios u ON u.id = pl.operador_id
    LIMIT 1;

    IF v_dup_operador IS NOT NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'PLANIFICACION_DUPLICADA',
            'error', 'El operador "' || v_dup_operador || '" ya tiene una planificación registrada para esta fecha.'
        );
    END IF;

    PERFORM mp.id
    FROM public.materia_prima mp
    WHERE mp.id IN (
        SELECT DISTINCT rmp.materia_prima_id
        FROM jsonb_array_elements(p_distribuciones) AS dist
        CROSS JOIN LATERAL jsonb_array_elements(COALESCE(dist->'recetas', '[]'::jsonb)) AS rec
        JOIN public.receta_materia_prima rmp ON rmp.receta_id = (rec->>'recetaId')::uuid
        WHERE COALESCE((rec->>'cantidad')::integer, 0) > 0
    )
    ORDER BY mp.id ASC
    FOR UPDATE;

    PERFORM mat.id
    FROM public.materiales mat
    WHERE mat.id IN (
        SELECT DISTINCT rm.material_id
        FROM jsonb_array_elements(p_distribuciones) AS dist
        CROSS JOIN LATERAL jsonb_array_elements(COALESCE(dist->'recetas', '[]'::jsonb)) AS rec
        JOIN public.receta_materiales rm ON rm.receta_id = (rec->>'recetaId')::uuid
        WHERE COALESCE((rec->>'cantidad')::integer, 0) > 0
    )
    ORDER BY mat.id ASC
    FOR UPDATE;

    WITH recetas_agrupadas AS (
        SELECT
            (rec->>'recetaId')::uuid AS receta_id,
            SUM(GREATEST(0, COALESCE((rec->>'cantidad')::integer, 0)))::integer AS total_stems
        FROM jsonb_array_elements(p_distribuciones) AS dist
        CROSS JOIN LATERAL jsonb_array_elements(COALESCE(dist->'recetas', '[]'::jsonb)) AS rec
        GROUP BY (rec->>'recetaId')::uuid
    ),
    req_mp AS (
        SELECT
            rmp.materia_prima_id AS id,
            SUM(ra.total_stems * rmp.cantidad)::integer AS requerido
        FROM recetas_agrupadas ra
        JOIN public.receta_materia_prima rmp ON rmp.receta_id = ra.receta_id
        WHERE ra.total_stems > 0
        GROUP BY rmp.materia_prima_id
    ),
    req_mat AS (
        SELECT
            rm.material_id AS id,
            SUM(ra.total_stems * rm.cantidad)::integer AS requerido
        FROM recetas_agrupadas ra
        JOIN public.receta_materiales rm ON rm.receta_id = ra.receta_id
        WHERE ra.total_stems > 0
        GROUP BY rm.material_id
    ),
    deficit AS (
        SELECT jsonb_build_object(
            'tipo', 'materia_prima',
            'id', r.id,
            'nombre', COALESCE(mp.variedad, 'Flor Desconocida'),
            'unidad', 'tallos',
            'requerido', r.requerido,
            'disponible', COALESCE(mp.cantidad_total, 0),
            'faltante', r.requerido - COALESCE(mp.cantidad_total, 0)
        ) AS item
        FROM req_mp r
        LEFT JOIN public.materia_prima mp ON mp.id = r.id
        WHERE COALESCE(mp.cantidad_total, 0) < r.requerido

        UNION ALL

        SELECT jsonb_build_object(
            'tipo', 'material',
            'id', r.id,
            'nombre', COALESCE(mat.nombre, 'Material Desconocido'),
            'unidad', 'unidades',
            'requerido', r.requerido,
            'disponible', COALESCE(mat.cantidad, 0),
            'faltante', r.requerido - COALESCE(mat.cantidad, 0)
        ) AS item
        FROM req_mat r
        LEFT JOIN public.materiales mat ON mat.id = r.id
        WHERE COALESCE(mat.cantidad, 0) < r.requerido
    )
    SELECT COALESCE(jsonb_agg(item), '[]'::jsonb)
    INTO v_faltantes
    FROM deficit;

    IF jsonb_array_length(v_faltantes) > 0 THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'STOCK_INSUFICIENTE',
            'error', 'El stock actual en bodega no cubre las cantidades solicitadas.',
            'faltantes', v_faltantes
        );
    END IF;

    IF p_pedidos_ids IS NOT NULL
       AND array_length(p_pedidos_ids, 1) > 0
       AND p_nuevos_detalles IS NOT NULL
       AND jsonb_typeof(p_nuevos_detalles) = 'array'
       AND jsonb_array_length(p_nuevos_detalles) > 0 THEN

        DELETE FROM public.pedido_detalles pd
        USING public.pedidos p
        WHERE pd.pedido_id = p.id
          AND p.id = ANY(p_pedidos_ids)
          AND p.estado = 'Pendiente';

        INSERT INTO public.pedido_detalles (pedido_id, receta_id, stems, cantidad, precio)
        SELECT
            det->>'pedido_id',
            (det->>'receta_id')::uuid,
            SUM(COALESCE((det->>'stems')::integer, 0))::integer,
            1,
            MAX(COALESCE((det->>'precio')::numeric, 0))
        FROM jsonb_array_elements(p_nuevos_detalles) AS det
        JOIN public.pedidos p ON p.id = (det->>'pedido_id')
        WHERE p.id = ANY(p_pedidos_ids)
          AND p.estado = 'Pendiente'
          AND COALESCE((det->>'stems')::integer, 0) > 0
        GROUP BY det->>'pedido_id', (det->>'receta_id')::uuid;
    END IF;

    FOR v_dist IN SELECT * FROM jsonb_array_elements(p_distribuciones)
    LOOP
        IF jsonb_typeof(v_dist->'recetas') = 'array' AND jsonb_array_length(v_dist->'recetas') > 0 THEN
            INSERT INTO public.planificaciones (operador_id, fecha, creado_en)
            VALUES (
                (v_dist->>'operadorId')::uuid,
                p_fecha,
                now()
            )
            RETURNING id INTO v_plan_id;

            INSERT INTO public.planificacion_recetas (planificacion_id, receta_id, cantidad)
            SELECT
                v_plan_id,
                (rec->>'recetaId')::uuid,
                SUM(GREATEST(1, COALESCE((rec->>'cantidad')::integer, 1)))::integer
            FROM jsonb_array_elements(v_dist->'recetas') AS rec
            GROUP BY (rec->>'recetaId')::uuid;

            v_count := v_count + 1;
        END IF;
    END LOOP;

    IF p_operadores_pedidos IS NOT NULL
       AND jsonb_typeof(p_operadores_pedidos) = 'array'
       AND jsonb_array_length(p_operadores_pedidos) > 0 THEN

        UPDATE public.pedidos p
        SET operador_id = (asig->>'operadorId')::uuid
        FROM jsonb_array_elements(p_operadores_pedidos) AS asig
        WHERE p.id = (asig->>'pedidoId')
          AND p.estado = 'Pendiente'
          AND (p_pedidos_ids IS NULL OR array_length(p_pedidos_ids, 1) IS NULL OR p.id = ANY(p_pedidos_ids));
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'planificaciones_creadas', v_count
    );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.rpc_crear_planificacion_con_stock(date, jsonb, text[], jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_crear_planificacion_con_stock(date, jsonb, text[], jsonb, jsonb) TO authenticated;


-- Function: rpc_registrar_produccion
CREATE OR REPLACE FUNCTION public.rpc_registrar_produccion(payload_produccion jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
    v_produccion_id UUID;
    v_detalle JSONB;
    v_cant_producida INTEGER;
    v_receta_id UUID;
    v_rm RECORD;
    v_mat RECORD;
    
    v_mp_consumo JSONB := '{}'::jsonb;
    v_mat_consumo JSONB := '{}'::jsonb;
    
    v_k TEXT;
    v_v NUMERIC;
    
    v_mp_id TEXT;
    v_mat_id TEXT;
    v_current_stock NUMERIC;
BEGIN
    -- 1. Insertar cabecera de producción
    INSERT INTO producciones (fecha, total, operador_id)
    VALUES (
        (payload_produccion->>'fecha')::DATE,
        (payload_produccion->>'total')::INTEGER,
        NULLIF(payload_produccion->>'operadorId', '')::UUID
    )
    RETURNING id INTO v_produccion_id;

    -- 2. Procesar detalles
    FOR v_detalle IN SELECT * FROM jsonb_array_elements(payload_produccion->'detalle')
    LOOP
        v_cant_producida := (v_detalle->>'cantidad')::INTEGER;
        
        IF v_cant_producida > 0 THEN
            -- Insertar detalle (usando ON CONFLICT para sumar si enviamos varias recetas de la misma categoría)
            INSERT INTO produccion_detalle (produccion_id, categoria, cantidad)
            VALUES (v_produccion_id, v_detalle->>'categoria', v_cant_producida)
            ON CONFLICT (produccion_id, categoria) 
            DO UPDATE SET cantidad = produccion_detalle.cantidad + EXCLUDED.cantidad;

            -- Encontrar la receta elegible. Prioridades:
            -- 1. Si enviaron receta_id, la usamos
            IF v_detalle->>'receta_id' IS NOT NULL THEN
                v_receta_id := (v_detalle->>'receta_id')::UUID;
            ELSE
                -- 2. Planificada
                -- 3. La primera de la categoría
                SELECT r.id INTO v_receta_id
                FROM recetas r
                LEFT JOIN planificacion_recetas pr ON pr.receta_id = r.id AND pr.planificacion_id IN (
                    SELECT id FROM planificaciones WHERE operador_id = NULLIF(payload_produccion->>'operadorId', '')::UUID AND fecha = (payload_produccion->>'fecha')::DATE
                )
                WHERE LOWER(TRIM(r.categoria)) = LOWER(TRIM(v_detalle->>'categoria'))
                ORDER BY 
                    CASE WHEN pr.planificacion_id IS NOT NULL THEN 0 ELSE 1 END,
                    r.fecha_creacion ASC
                LIMIT 1;
            END IF;

            IF v_receta_id IS NOT NULL THEN
                -- Procesar materia prima
                FOR v_rm IN SELECT materia_prima_id, cantidad FROM receta_materia_prima WHERE receta_id = v_receta_id
                LOOP
                    -- acumular en JSON
                    v_mp_consumo := jsonb_set(
                        v_mp_consumo, 
                        ARRAY[v_rm.materia_prima_id::TEXT], 
                        to_jsonb(COALESCE((v_mp_consumo->>v_rm.materia_prima_id::TEXT)::NUMERIC, 0) + (v_rm.cantidad * v_cant_producida))
                    );
                    -- Insertar consumo
                    INSERT INTO produccion_consumos (produccion_id, tipo, materia_prima_id, material_id, cantidad_consumida)
                    VALUES (v_produccion_id, 'materia_prima', v_rm.materia_prima_id, NULL, v_rm.cantidad * v_cant_producida);
                END LOOP;

                -- Procesar materiales
                FOR v_mat IN SELECT material_id, cantidad FROM receta_materiales WHERE receta_id = v_receta_id
                LOOP
                    v_mat_consumo := jsonb_set(
                        v_mat_consumo, 
                        ARRAY[v_mat.material_id::TEXT], 
                        to_jsonb(COALESCE((v_mat_consumo->>v_mat.material_id::TEXT)::NUMERIC, 0) + (v_mat.cantidad * v_cant_producida))
                    );
                    -- Insertar consumo
                    INSERT INTO produccion_consumos (produccion_id, tipo, materia_prima_id, material_id, cantidad_consumida)
                    VALUES (v_produccion_id, 'material', NULL, v_mat.material_id, v_mat.cantidad * v_cant_producida);
                END LOOP;
            END IF;
        END IF;
    END LOOP;

    -- 3. Descontar stock acumulado
    -- Materia prima
    FOR v_k, v_v IN SELECT * FROM jsonb_each_text(v_mp_consumo)
    LOOP
        v_mp_id := v_k;
        
        SELECT cantidad_total INTO v_current_stock FROM materia_prima WHERE id = v_mp_id FOR UPDATE;
        
        UPDATE materia_prima 
        SET cantidad_total = GREATEST(0, v_current_stock - v_v) 
        WHERE id = v_mp_id;
    END LOOP;

    -- Materiales
    FOR v_k, v_v IN SELECT * FROM jsonb_each_text(v_mat_consumo)
    LOOP
        v_mat_id := v_k;
        
        SELECT cantidad INTO v_current_stock FROM materiales WHERE id = v_mat_id FOR UPDATE;
        
        UPDATE materiales 
        SET cantidad = GREATEST(0, v_current_stock - v_v) 
        WHERE id = v_mat_id;
    END LOOP;

    RETURN jsonb_build_object('success', true, 'produccion_id', v_produccion_id);
EXCEPTION WHEN OTHERS THEN
    RAISE;
END;
$function$


