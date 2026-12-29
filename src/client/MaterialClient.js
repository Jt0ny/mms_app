import axios from "axios";
import { supabase } from "./supabase";

const API_URL = window.__ENV__?.VITE_API_MATERIALES_URL || import.meta.env.VITE_API_MATERIALES_URL;

export default {
  async sincronizarConSupabase() {
    try {

      const response = await axios.get(API_URL);
      const materialesExternos = response.data || [];

      if (materialesExternos.length === 0) {
        return { success: true };
      }

      const { data: existentes, error: queryErr } = await supabase
        .from('materiales').select('*');

      if (queryErr) throw queryErr;

      const mapExistentesPorId = new Map(
        (existentes || []).map(e => [String(e.id), e])
      );
      const mapExistentesPorNombre = new Map(
        (existentes || []).map(e => [String(e.nombre).toLowerCase().trim(), e])
      );

      const upsertData = [];
      for (const m of materialesExternos) {
        const idStr = String(m.id);
        const nombreNormalizado = String(m.nombre || '').toLowerCase().trim();
        const cantidadExterna = m.cantidad ?? m.cantidadTotal ?? m.cantidad_total ?? 0;

        const actual = mapExistentesPorId.get(idStr) || mapExistentesPorNombre.get(nombreNormalizado);

        if (actual) {
          // Si existe, conserva datos locales y suma el stock entrante
          upsertData.push({
            ...actual,
            cantidad: (actual.cantidad || 0) + cantidadExterna,
            nombre: m.nombre
          });
        } else {
          upsertData.push({
            id: idStr,
            nombre: m.nombre,
            cantidad: cantidadExterna,
            descripcion: m.descripcion || null
          });
        }
      }

      if (upsertData.length > 0) {
        const { error } = await supabase
          .from('materiales')
          .upsert(upsertData);

        if (error) throw error;
      }

      return { success: true };
    } catch (error) {
      console.error("Error al sincronizar materiales con Supabase:", error);
      return { success: false, error };
    }
  },

  async obtenerMateriales() {
    try {
      const { data, error } = await supabase
        .from('materiales')
        .select('*')
        .order('nombre', { ascending: true });

      if (error) throw error;
      return { success: true, data: data || [] };
    } catch (error) {
      console.error("Error al obtener materiales desde Supabase:", error);
      return { success: false, error };
    }
  },

  // Suma al stock existente o genera nuevo registro si no existe
  async cargarMateriales(data) {
    try {
      const { data: existentes, error: queryErr } = await supabase
        .from('materiales')
        .select('id, nombre, cantidad');

      if (queryErr) throw queryErr;

      const mapExistentes = new Map(
        (existentes || []).map(e => [e.nombre.toLowerCase().trim(), e])
      );

      const payload = data.map(m => {
        const nombre = String(m.nombre || '').trim();
        const existente = mapExistentes.get(nombre.toLowerCase());
        const cantidadExistente = existente ? (parseInt(existente.cantidad) || 0) : 0;
        const cantidadIngresada = parseInt(m.cantidad) || 0;

        return {
          id: existente ? existente.id : crypto.randomUUID(),
          nombre,
          cantidad: cantidadExistente + cantidadIngresada,
          descripcion: m.descripcion || null
        };
      });

      const { error } = await supabase
        .from('materiales')
        .upsert(payload);

      if (error) throw error;

      return { success: true };
    } catch (error) {
      console.error("Error al guardar materiales en Supabase:", error);
      return { success: false, error };
    }
  },

  async agregarMaterial(data) {
    try {
      const { error } = await supabase
        .from('materiales')
        .insert({
          id: crypto.randomUUID(),
          nombre: data.nombre,
          cantidad: parseInt(data.cantidad) || 0,
          descripcion: data.descripcion || null
        });

      if (error) throw error;
      return { success: true };
    } catch (error) {
      console.error("Error al agregar material en Supabase:", error);
      return { success: false, error };
    }
  },

  async eliminarMaterial(id) {
    try {
      const { error } = await supabase
        .from('materiales')
        .delete()
        .eq('id', id);

      if (error) throw error;

      return { success: true };
    } catch (error) {
      console.error(`Error al eliminar material con ID ${id} en Supabase:`, error);
      return { success: false, error };
    }
  },
};
