import { supabase } from './supabase'

const MERMA_SELECT = `
    id,
    fecha,
    tipo,
    material_id,
    materia_prima_id,
    receta_id,
    cantidad,
    motivo,
    operador_id,
    creado_en,
    usuarios ( nombre ),
    materiales ( nombre ),
    materia_prima ( variedad ),
    recetas ( nombre )
`

function _mapearMerma(item) {
    let nombre = 'Desconocido'
    let referenciaId = null

    if (item.tipo === 'material') {
        nombre = item.materiales?.nombre || ''
        referenciaId = item.material_id
    } else if (item.tipo === 'materia_prima') {
        nombre = item.materia_prima?.variedad || ''
        referenciaId = item.materia_prima_id
    } else if (item.tipo === 'producto_terminado') {
        nombre = item.recetas?.nombre || ''
        referenciaId = item.receta_id
    }

    return {
        id: item.id,
        fecha: item.fecha,
        tipo: item.tipo,
        referenciaId,
        nombre,
        cantidad: item.cantidad,
        motivo: item.motivo,
        creadoEn: item.creado_en,
        operadorId: item.operador_id,
        operadorNombre: item.usuarios?.nombre || 'sistema'
    }
}

export default {
    async obtenerMermas() {
        try {
            const { data, error } = await supabase
                .from('mermas')
                .select(MERMA_SELECT)
                .order('creado_en', { ascending: false })

            if (error) throw error

            return {
                success: true,
                data: (data || []).map(_mapearMerma)
            }
        } catch (error) {
            console.error('Error al obtener mermas desde Supabase:', error)
            return { success: false, error }
        }
    },

    async eliminarMerma(id) {
        try {
            const { error } = await supabase
                .from('mermas')
                .delete()
                .eq('id', id)

            if (error) throw error
            return { success: true }
        } catch (error) {
            console.error(`Error al eliminar merma con ID ${id} en Supabase:`, error)
            return { success: false, error }
        }
    },

    async registrarMermaConDescuento(payload) {
        try {
            const { data, error } = await supabase.rpc('rpc_registrar_merma', {
                payload_merma: payload
            })

            if (error) throw error

            const { data: mermaData, error: fetchError } = await supabase
                .from('mermas')
                .select(MERMA_SELECT)
                .eq('id', data.merma_id)
                .single()

            if (fetchError) throw fetchError

            return {
                success: true,
                data: {
                    nuevaMerma: _mapearMerma(mermaData),
                    mensajeExito: 'Merma registrada e inventario actualizado.'
                }
            }
        } catch (error) {
            console.error('Error en registrarMermaConDescuento con RPC:', error)
            return { success: false, error }
        }
    }
}
