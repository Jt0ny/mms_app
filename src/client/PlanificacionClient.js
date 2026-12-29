import { supabase } from './supabase'

export default {

    async _queryPlanificaciones(filtroColumna, filtroValor) {
        try {
            const { data, error } = await supabase
                .from('planificaciones')
                .select(`
                    id,
                    operador_id,
                    fecha,
                    creado_en,
                    usuarios (nombre),
                    planificacion_recetas (
                        cantidad,
                        recetas (
                            id,
                            nombre,
                            categoria
                        )
                    )
                `)
                .eq(filtroColumna, filtroValor)
                .order('creado_en', { ascending: false });

            if (error) throw error;

            return {
                success: true, data: (data || []).map(item => ({
                    id: item.id,
                    operadorId: item.operador_id,
                    operadorNombre: item.usuarios?.nombre || 'Operador Desconocido',
                    fecha: item.fecha,
                    creadoEn: item.creado_en,
                    recetas: (item.planificacion_recetas || []).map(pr => ({
                        recetaId: pr.recetas?.id,
                        nombre: pr.recetas?.nombre || 'Receta Desconocida',
                        categoria: pr.recetas?.categoria || '',
                        cantidad: pr.cantidad
                    }))
                }))
            };
        } catch (error) {
            console.error(`Error al obtener planificaciones por ${filtroColumna} desde Supabase:`, error);
            return { success: false, error };
        }
    },

    async obtenerPlanificacionesPorFecha(fecha) {
        return await this._queryPlanificaciones('fecha', fecha);
    },

    async eliminarPlanificacionesPorFecha(fecha) {
        try {
            const { error } = await supabase
                .from('planificaciones')
                .delete()
                .eq('fecha', fecha);

            if (error) throw error;

            await supabase
                .from('pedidos')
                .update({ operador_id: null })
                .lte('fecha_pedido', fecha)
                .eq('estado', 'Pendiente');

            return { success: true };
        } catch (error) {
            console.error('Error al eliminar planificaciones por fecha en Supabase:', error);
            return { success: false, error };
        }
    },

    async crearPlanificacionesConStock({ fecha, distribuciones, pedidosIds = [], nuevosDetalles = [], operadoresPedidos = [] }) {
        try {
            const { data, error } = await supabase.rpc('rpc_crear_planificacion_con_stock', {
                p_fecha: fecha,
                p_distribuciones: distribuciones,
                p_pedidos_ids: pedidosIds,
                p_nuevos_detalles: nuevosDetalles,
                p_operadores_pedidos: operadoresPedidos
            });

            if (error) throw error;

            if (data?.success === false) {
                return {
                    success: false,
                    code: data.code || 'ERROR_VALIDACION',
                    error: data.error || 'No se pudo validar el stock para guardar la planificación.',
                    faltantes: data.faltantes || []
                };
            }

            return { success: true, data };
        } catch (error) {
            console.error('Error al crear planificaciones con validación de stock en Supabase:', error);
            return {
                success: false,
                code: error?.code || 'RPC_ERROR',
                error: error?.message || 'Error al guardar las planificaciones en el servidor.',
                faltantes: []
            };
        }
    },

    async obtenerPlanificacionesPorOperador(operadorId) {
        return await this._queryPlanificaciones('operador_id', operadorId);
    }

}