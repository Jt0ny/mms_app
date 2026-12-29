<template>
  <div class="page-container mermas-page">
    <div class="page-content-wrap">
      <div class="page-header">
        <div>
          <h1 class="page-title">Mermas de Producción</h1>
          <p class="page-subtitle">Gestiona mermas diarias, materias primas y materiales utilizados.</p>

        </div>
      </div>

      <Alertas :mensaje="mensaje" />

      <div class="main-layout-split with-preview">
        <div class="panel-column">
          <MermaForm :materia-prima-lista="materiaPrimaFiltrada" :materiales-lista="materialesFiltrados"
            :recetas-lista="recetasFiltradas" :operadores-lista="operadores" :filtro-info="filtroActivoInfo"
            :cargando-recursos="cargandoRecursos" :guardando="guardando" @guardar="registrarMerma"
            @cambio-filtro="filtrarRecursos"
            @notificar="mostrarMensaje($event.tipo, $event.texto)" />
        </div>

        <div class="panel-column">
          <MermaList :mermas="mermas" :cargando="cargandoMermas" @eliminar="confirmarEliminarMerma" />
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import Alertas from '../components/shared/Alertas.vue'
import MermaForm from '../components/mermas/MermaForm.vue'
import MermaList from '../components/mermas/MermaList.vue'

import MermaClient from '../client/MermaClient'

import { useMensajes } from '../composables/useMensajes.js'
import { useCatalogos } from '../composables/useCatalogos.js'
import { useFiltroRecursos } from '../composables/useFiltroRecursos.js'

export default {
  name: 'MermasPage',
  components: {
    Alertas,
    MermaForm,
    MermaList
  },
  setup() {
    const { mensaje, mostrarMensaje } = useMensajes()
    const catalogos = useCatalogos()

    const filtro = useFiltroRecursos(catalogos)

    return {
      mensaje,
      mostrarMensaje,
      catalogos,
      materiaPrimaFiltrada: filtro.materiaPrimaFiltrada,
      materialesFiltrados: filtro.materialesFiltrados,
      recetasFiltradas: filtro.recetasFiltradas,
      filtroActivoInfo: filtro.filtroActivoInfo,
      cargandoRecursos: filtro.cargandoRecursos,
      filtrarRecursosBase: filtro.filtrarRecursos
    }
  },

  data() {
    return {
      mermas: [],
      materiales: [],
      materiaPrima: [],
      recetas: [],
      operadores: [],
      ultimoFiltro: null,
      cargandoMermas: false,
      guardando: false
    }
  },
  mounted() {
    this.cargarDatos()
  },
  methods: {
    async cargarDatos(forceRefresh = false) {
      this.cargandoMermas = true
      this.cargandoRecursos = true

      const responseMermas = await MermaClient.obtenerMermas()
      if (responseMermas?.success === false) {
        this.mermas = []
        this.mostrarMensaje('error', 'Error al cargar el historial de mermas')
      } else {
        this.mermas = responseMermas?.data ?? []
      }
      this.cargandoMermas = false

      const opRes = await this.catalogos.obtenerOperadores()
      this.operadores = opRes?.data ?? []

      const [materialesRes, recetasRes, mpRes] = await Promise.all([
        this.catalogos.obtenerMateriales(forceRefresh),
        this.catalogos.obtenerRecetas(),
        this.catalogos.obtenerMateriaPrima(forceRefresh)
      ])

      this.materiales = materialesRes?.data ?? []
      this.recetas = recetasRes?.data ?? []
      this.materiaPrima = mpRes?.data ?? []

      if (this.ultimoFiltro?.operadorId) {
        await this.filtrarRecursosBase(this.ultimoFiltro, {
          materiaPrima: this.materiaPrima,
          materiales: this.materiales,
          recetas: this.recetas,
          operadores: this.operadores
        })
      } else {
        this.materialesFiltrados = this.materiales
        this.recetasFiltradas = this.recetas
        this.materiaPrimaFiltrada = this.materiaPrima
      }

      this.cargandoRecursos = false
    },
    async registrarMerma(payload) {
      this.guardando = true

      const response = await MermaClient.registrarMermaConDescuento(payload)

      if (response.success) {
        const { nuevaMerma, mensajeExito } = response.data
        this.mermas.unshift(nuevaMerma)
        this.mostrarMensaje('exito', mensajeExito)

        // Forzar refresco de catálogos para reflejar el stock descontado
        await this.cargarDatos(true)
      } else {
        this.mostrarMensaje('error', 'No se pudo registrar la merma.')
      }

      this.guardando = false
    },

    async filtrarRecursos(params) {
      this.ultimoFiltro = params
      await this.filtrarRecursosBase(params, {
        materiaPrima: this.materiaPrima,
        materiales: this.materiales,
        recetas: this.recetas,
        operadores: this.operadores
      })
    },
    async confirmarEliminarMerma(item) {

      const response = await MermaClient.eliminarMerma(item.id)
      if (response.success) {
        this.mermas = this.mermas.filter(m => m.id !== item.id)
        this.mostrarMensaje('exito', 'Registro de merma eliminado.')
      } else {
        this.mostrarMensaje('error', 'No se pudo eliminar el registro.')
      }
    }
  }
}
</script>
