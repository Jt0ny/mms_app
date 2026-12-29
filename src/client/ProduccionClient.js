import { supabase } from './supabase'

export default {
    async obtenerProducciones() {
        try {
            const { data, error } = await supabase
                .from('producciones')
                .select(`
                    id,
                    fecha,
                    total,
                    operador_id,
                    creado_en,
                    usuarios ( nombre ),
                    detalle:produccion_detalle (
                        categoria,
                        cantidad
                    )
                `)
                .order('fecha', { ascending: false });

            if (error) throw error;

            return {
                success: true, data: (data || []).map(p => ({
                    id: p.id,
                    fecha: p.fecha,
                    total: p.total,
                    operadorId: p.operador_id,
                    operadorNombre: p.usuarios?.nombre || '',
                    creadoEn: p.creado_en,
                    detalle: p.detalle || []
                }))
            };
        } catch (error) {
            console.error('Error al obtener producciones:', error);
            return { success: false, error };
        }
    },

    async existeProduccion(operadorId, fecha) {
        try {
            const { data, error } = await supabase
                .from('producciones')
                .select('id')
                .eq('operador_id', operadorId)
                .eq('fecha', fecha)
                .limit(1);

            if (error) throw error;
            return { success: true, existe: data && data.length > 0 };
        } catch (error) {
            console.error('Error verificando existencia de producción:', error);
            return { success: false, error };
        }
    },

    async agregarProduccion(payload) {
        try {
            const { data, error } = await supabase.rpc('rpc_registrar_produccion', {
                payload_produccion: payload
            });

            if (error) throw error;

            return { success: true, data: { id: data.produccion_id } };
        } catch (error) {
            console.error('Error al agregar producción con RPC:', error);
            if (error?.code === '23505') {
                return { success: false, error: 'Ya existe un registro de producción para hoy.' };
            }
            return { success: false, error };
        }
    }
}