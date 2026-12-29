import { supabase } from './supabase'
import PlanificacionClient from './PlanificacionClient'
import { normalizarCategoria } from '../utils/planificacionStock.js'

export default {
    async _obtenerPedidosPendientes(fecha) {
        const { data, error } = await supabase
            .from('pedidos')
            .select(`
                id,
                fecha_pedido,
                fecha_creacion,
                estado,
                operador_id,
                cliente_facturacion:cliente_facturacion_id ( nombre ),
                pedido_detalles (
                    stems,
                    precio,
                    recetas (
                        id,
                        nombre,
                        categoria
                    )
                )
            `)
            .lte('fecha_pedido', fecha)
            .eq('estado', 'Pendiente')
            .order('fecha_pedido', { ascending: true })
            .order('fecha_creacion', { ascending: true });

        if (error) throw error;
        return data || [];
    },

    // 3: reparto equitativo 
    distribuirEquitativamente(operadores, gruposReceta) {
        if (!operadores.length || !gruposReceta.length) return [];

        const totalStemsGlobal = gruposReceta.reduce((s, g) => s + g.totalStems, 0);
        if (totalStemsGlobal <= 0) return [];

        const numOperadores = operadores.length;
        const cupoBase = Math.floor(totalStemsGlobal / numOperadores);
        const residuo = totalStemsGlobal % numOperadores;

        const carga = operadores.map((op, idx) => ({
            operador: op,
            ordenOriginal: idx,
            metaStems: idx < residuo ? cupoBase + 1 : cupoBase,
            recetas: [],
            stemsTotal: 0
        }));

        const recetasOrdenadas = [...gruposReceta].sort((a, b) => b.totalStems - a.totalStems);

        for (const grupo of recetasOrdenadas) {
            let stemsRestantes = grupo.totalStems;

            while (stemsRestantes > 0) {
                const candidatos = carga
                    .filter(c => c.stemsTotal < c.metaStems)
                    .sort((a, b) => a.stemsTotal - b.stemsTotal || a.ordenOriginal - b.ordenOriginal);

                const op = candidatos[0];
                if (!op) break;

                const cupoDisponible = op.metaStems - op.stemsTotal;
                const stemsParaEste = Math.min(stemsRestantes, cupoDisponible);
                if (stemsParaEste <= 0) break;

                const recetaExistente = op.recetas.find(r => r.recetaId === grupo.recetaId);
                if (recetaExistente) {
                    recetaExistente.cantidad += stemsParaEste;
                } else {
                    op.recetas.push({
                        recetaId: grupo.recetaId,
                        nombre: grupo.nombre,
                        cantidad: stemsParaEste
                    });
                }

                op.stemsTotal += stemsParaEste;
                stemsRestantes -= stemsParaEste;
            }
        }

        return carga
            .filter(c => c.recetas.length > 0)
            .sort((a, b) => a.ordenOriginal - b.ordenOriginal);
    },

    _construirAsignacionesConPedidosFIFO(dist, gruposReceta) {
        // Clonar colas por receta para repartir en FIFO sin cambiar el respaldo
        const colasPorReceta = new Map();
        for (const g of (gruposReceta || [])) {
            colasPorReceta.set(g.recetaId, {
                categoria: g.categoria || '',
                cursor: 0,
                items: (g.pedidos || []).map(p => ({
                    pedidoId: p.pedidoId,
                    cliente: p.cliente,
                    categoria: p.categoria || g.categoria || '',
                    restante: parseInt(p.stems) || 0
                }))
            });
        }

        return dist.map(d => {
            const pedidosMapa = new Map();

            const recetas = d.recetas.map(r => {
                const cola = colasPorReceta.get(r.recetaId);
                let porCubrir = parseInt(r.cantidad) || 0;

                if (cola) {
                    while (porCubrir > 0 && cola.cursor < cola.items.length) {
                        const actual = cola.items[cola.cursor];
                        const tomados = Math.min(porCubrir, actual.restante);

                        if (tomados > 0) {
                            const key = `${actual.pedidoId}-${actual.categoria}`;
                            if (pedidosMapa.has(key)) {
                                pedidosMapa.get(key).stems += tomados;
                            } else {
                                pedidosMapa.set(key, {
                                    pedidoId: actual.pedidoId,
                                    cliente: actual.cliente,
                                    categoria: actual.categoria,
                                    stems: tomados
                                });
                            }
                            actual.restante -= tomados;
                            porCubrir -= tomados;
                        }

                        if (actual.restante <= 0) {
                            cola.cursor++;
                        }
                    }
                }

                return {
                    recetaId: r.recetaId,
                    nombre: r.nombre,
                    categoria: cola?.categoria || '',
                    cantidad: r.cantidad
                };
            });

            return {
                operador: d.operador,
                recetas,
                pedidosAsignados: Array.from(pedidosMapa.values()),
                stemsTotal: d.stemsTotal
            };
        });
    },

    // 2: asignación FIFO a recetas y reparto entre operadores
    asignarYDistribuir(pedidosPlanificables, mapeoAjustado, todasLasRecetas, operadoresActivos) {
        const categoriasMap = new Map();

        for (const ped of (pedidosPlanificables || [])) {
            for (const det of (ped.detalles || [])) {
                const catOriginal = String(det.categoria || '').trim();
                const catKey = normalizarCategoria(catOriginal);
                if (!catKey) continue;

                const stems = parseInt(det.stems) || 0;
                if (stems <= 0) continue;

                if (!categoriasMap.has(catKey)) {
                    categoriasMap.set(catKey, {
                        categoria: catOriginal,
                        catKey,
                        totalStems: 0,
                        pedidos: []
                    });
                }

                const entry = categoriasMap.get(catKey);
                entry.totalStems += stems;

                const existente = entry.pedidos.find(p => p.pedidoId === ped.id);
                if (existente) {
                    existente.stems += stems;
                } else {
                    entry.pedidos.push({
                        pedidoId: ped.id,
                        cliente: ped.cliente,
                        categoria: entry.categoria,
                        stems
                    });
                }
            }
        }

        const mapeoNormalizado = new Map();
        for (const [catName, rows] of Object.entries(mapeoAjustado || {})) {
            mapeoNormalizado.set(normalizarCategoria(catName), rows || []);
        }

        const gruposReceta = [];

        categoriasMap.forEach(cat => {
            const mappings = (mapeoNormalizado.get(cat.catKey) || [])
                .filter(m => m.recetaId && (parseInt(m.stems) || 0) > 0);

            if (!mappings.length) return;

            const targetRecipes = mappings.map(m => {
                const recetaObj = todasLasRecetas.find(r => r.id === m.recetaId);
                return {
                    recetaId: m.recetaId,
                    nombre: recetaObj ? recetaObj.nombre : `Receta ${cat.categoria}`,
                    categoria: cat.categoria,
                    capacity: parseInt(m.stems) || 0,
                    pedidos: []
                };
            });

            let recipeIdx = 0;
            for (const p of cat.pedidos) {
                let remainingStems = p.stems;
                while (remainingStems > 0 && recipeIdx < targetRecipes.length) {
                    const currentRecipe = targetRecipes[recipeIdx];
                    const allocatedStems = Math.min(remainingStems, currentRecipe.capacity);

                    if (allocatedStems > 0) {
                        currentRecipe.pedidos.push({
                            pedidoId: p.pedidoId,
                            cliente: p.cliente,
                            categoria: p.categoria,
                            stems: allocatedStems
                        });
                        currentRecipe.capacity -= allocatedStems;
                        remainingStems -= allocatedStems;
                    }

                    if (currentRecipe.capacity <= 0) {
                        recipeIdx++;
                    }
                }
            }

            mappings.forEach((m, i) => {
                const total = parseInt(m.stems) || 0;
                if (targetRecipes[i] && total > 0) {
                    targetRecipes[i].totalStems = total;
                    gruposReceta.push(targetRecipes[i]);
                }
            });
        });

        const dist = this.distribuirEquitativamente(operadoresActivos, gruposReceta);
        const asignaciones = this._construirAsignacionesConPedidosFIFO(dist, gruposReceta);

        return { asignaciones, gruposRecetaBackup: gruposReceta };
    },

    redistribuirCarga(operadoresActivos, gruposRecetaBackup) {
        const dist = this.distribuirEquitativamente(operadoresActivos, gruposRecetaBackup);
        return this._construirAsignacionesConPedidosFIFO(dist, gruposRecetaBackup);
    },

    // 4: Registro de planificaciones con validación de existencias en el servidor
    async crearPlanificacionesMasivas(distribuciones, fecha, evaluacionStock = null) {
        const distribucionesPayload = (distribuciones || []).map(dist => ({
            operadorId: dist.operador.id,
            recetas: (dist.recetas || []).map(r => ({
                recetaId: r.recetaId,
                cantidad: Math.max(1, parseInt(r.cantidad) || 1)
            }))
        }));

        const pedidosPlanificables = evaluacionStock?.pedidosPlanificables || [];
        const pedidosIds = evaluacionStock?.pedidosPlanificablesIds || [];
        const nuevosDetalles = evaluacionStock?.nuevosDetallesPedidos || [];

        // Asignar pedido al operador que elabora su mayor fracción de tallos
        const stemsPedidoPorOperador = new Map();
        for (const dist of (distribuciones || [])) {
            const opId = dist.operador?.id;
            if (!opId) continue;
            for (const p of (dist.pedidosAsignados || [])) {
                if (!stemsPedidoPorOperador.has(p.pedidoId)) {
                    stemsPedidoPorOperador.set(p.pedidoId, new Map());
                }
                const mapaOp = stemsPedidoPorOperador.get(p.pedidoId);
                mapaOp.set(opId, (mapaOp.get(opId) || 0) + (parseInt(p.stems) || 0));
            }
        }

        const operadoresPedidos = [];
        for (const ped of pedidosPlanificables) {
            const mapaOp = stemsPedidoPorOperador.get(ped.id);
            let maxStems = -1;
            let operadorElegidoId = distribucionesPayload[0]?.operadorId || null;

            if (mapaOp) {
                mapaOp.forEach((stems, opId) => {
                    if (stems > maxStems) {
                        maxStems = stems;
                        operadorElegidoId = opId;
                    }
                });
            }

            if (operadorElegidoId) {
                operadoresPedidos.push({
                    pedidoId: ped.id,
                    operadorId: operadorElegidoId
                });
            }
        }

        const res = await PlanificacionClient.crearPlanificacionesConStock({
            fecha,
            distribuciones: distribucionesPayload,
            pedidosIds,
            nuevosDetalles,
            operadoresPedidos
        });

        if (!res.success) {
            return {
                success: false,
                code: res.code,
                error: res.error,
                faltantes: res.faltantes || [],
                exitosos: 0,
                fallidos: [{ nombre: 'Planificación', motivo: res.error }]
            };
        }

        return {
            success: true,
            exitosos: distribucionesPayload.length,
            fallidos: []
        };
    },

    // 1: agrupación por categoría y lista priorizada (atrasados -> hoy)
    async obtenerPedidosAgrupadosPorCategoria(fecha) {
        try {
            const data = await this._obtenerPedidosPendientes(fecha);

            const mapaCategorias = new Map();
            const pedidosOrdenados = [];

            for (const pedido of (data || [])) {
                const clienteNombre = pedido.cliente_facturacion?.nombre || 'Cliente Desconocido';
                const esAtrasado = String(pedido.fecha_pedido || '') < String(fecha || '');
                const detallesLimpios = [];

                for (const detalle of (pedido.pedido_detalles || [])) {
                    const receta = detalle.recetas;
                    if (!receta) continue;

                    const categoria = String(receta.categoria || '').trim();
                    const catKey = normalizarCategoria(categoria);
                    if (!catKey) continue;

                    const stems = parseInt(detalle.stems) || 0;
                    if (stems <= 0) continue;

                    detallesLimpios.push({
                        categoria,
                        stems,
                        precio: Number(detalle.precio) || 0,
                        recetaOriginalId: receta.id
                    });

                    if (mapaCategorias.has(catKey)) {
                        const entry = mapaCategorias.get(catKey);
                        entry.totalStems += stems;
                        if (esAtrasado) entry.tieneAtrasados = true;

                        const pedExistente = entry.pedidos.find(p => p.pedidoId === pedido.id);
                        if (pedExistente) {
                            pedExistente.stems += stems;
                        } else {
                            entry.pedidos.push({
                                pedidoId: pedido.id,
                                cliente: clienteNombre,
                                categoria: entry.categoria,
                                stems,
                                esAtrasado
                            });
                        }

                        const recetaExistente = entry.recetasMapeadas.find(r => r.recetaId === receta.id);
                        if (recetaExistente) {
                            recetaExistente.stems += stems;
                        } else {
                            entry.recetasMapeadas.push({
                                recetaId: receta.id,
                                stems
                            });
                        }
                    } else {
                        mapaCategorias.set(catKey, {
                            categoria,
                            tieneAtrasados: esAtrasado,
                            totalStems: stems,
                            pedidos: [{
                                pedidoId: pedido.id,
                                cliente: clienteNombre,
                                categoria,
                                stems,
                                esAtrasado
                            }],
                            recetasMapeadas: [{
                                recetaId: receta.id,
                                stems
                            }]
                        });
                    }
                }

                if (detallesLimpios.length > 0) {
                    pedidosOrdenados.push({
                        id: pedido.id,
                        fechaPedido: pedido.fecha_pedido,
                        fechaCreacion: pedido.fecha_creacion,
                        esAtrasado,
                        cliente: clienteNombre,
                        detalles: detallesLimpios
                    });
                }
            }

            const categorias = Array.from(mapaCategorias.values()).sort((a, b) => {
                if (a.tieneAtrasados !== b.tieneAtrasados) {
                    return a.tieneAtrasados ? -1 : 1;
                }
                return b.totalStems - a.totalStems;
            });

            return { categorias, pedidosOrdenados };
        } catch (error) {
            console.error('Error al obtener pedidos agrupados por categoría:', error);
            throw error;
        }
    }
}
