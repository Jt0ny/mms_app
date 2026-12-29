import { supabase } from "./supabase";
import { obtenerFechaHoy } from "../utils/date.js";

export default {
    async yaSincronizadoHoy(modulo) {
        try {
            const hoy = obtenerFechaHoy();
            const { data, error } = await supabase
                .from('sync_log')
                .select('id')
                .eq('modulo', modulo)
                .eq('fecha_sync', hoy);

            if (error) throw error;
            return data && data.length > 0;
        } catch (error) {
            console.error(`Error al verificar sync_log para ${modulo}:`, error);
            return false; // En caso de error, permitimos sincronizar
        }
    },

    async registrarSync(modulo) {
        try {
            const hoy = obtenerFechaHoy();

            const yaRegistrado = await this.yaSincronizadoHoy(modulo);
            if (yaRegistrado) return { success: true };

            const { error } = await supabase
                .from('sync_log')
                .insert([{ modulo: modulo, fecha_sync: hoy }]);

            if (error) throw error;
            return { success: true };
        } catch (error) {
            console.error(`Error al registrar sync_log para ${modulo}:`, error);
            return { success: false, error };
        }
    }
}
