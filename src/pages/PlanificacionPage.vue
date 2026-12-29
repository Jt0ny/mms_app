<template>
    <div class="page-container planificacion-page">
        <div class="page-content-wrap">
            <div class="page-header">
                <div>
                    <h1 class="page-title">Planificación</h1>
                    <p class="page-subtitle">
                        Selecciona una fecha y distribuye los pedidos pendientes entre operadores de forma automática y equitativa.
                    </p>
                </div>
            </div>

            <PlanificacionAsignacion v-model:fechaSeleccionada="fechaSeleccionada" :cargando-auto="cargandoAuto"
                :guardando="guardando" :mostrar-limpiar="asignaciones.length > 0"
                @distribuir="distribuirAutomaticamente" @limpiar="limpiarTodo" />

            <Alertas :mensaje="mensaje" />
            <Alertas v-if="planificacionesGuardadas.length > 0 && !mensaje?.texto"
                :mensaje="{ tipo: 'exito', texto: 'La planificación para esta fecha se encuentra registrada correctamente.' }" />

            <PlanificacionView v-if="planificacionesGuardadas.length > 0" :planificaciones="planificacionesGuardadas"
                :fecha-seleccionada="fechaSeleccionada" :eliminando="eliminandoPlanificaciones"
                @eliminar="eliminarPlanificacionesDelDia" />

            <div v-else-if="!cargandoAuto && asignaciones.length === 0 && !mostrarMapeoWizard" class="empty-state-card">
                <p>
                    Selecciona una fecha y presiona <strong><BoltIcon class="icon-sm icon-inline text-primary" /> Distribuir automáticamente</strong> para generar la
                    planificación según los pedidos pendientes del día.
                </p>
            </div>

            <div v-else-if="cargandoAuto && !mostrarMapeoWizard" class="empty-state-card">
                <p>Analizando pedidos, inventario y distribuyendo carga entre operadores...</p>
            </div>

            <PlanificacionMapeoRecetas v-else-if="mostrarMapeoWizard" :categorias-requeridas="categoriasRequeridas"
                :todas-las-recetas="todasLasRecetas" :pedidos-ordenados="pedidosOrdenados"
                :materia-prima-stock="materiaPrimaStock" :materiales-stock="materialesStock"
                @confirmar="confirmarMapeoYPlanificar"
                @cancelar="mostrarMapeoWizard = false; cargandoAuto = false" />

            <template v-else-if="asignaciones.length > 0">
                <PlanificacionResumen :fecha-seleccionada="fechaSeleccionada" :total-operadores="asignaciones.length"
                    :total-recetas="totalRecetasGlobal" :total-stems="totalStemsGlobal" :guardando="guardando"
                    :mensaje-inline="mensajeInline" :asignaciones="asignaciones" @guardar="guardarTodas" />

                <div class="page-grid">
                    <PlanificacionOperadorCard v-for="(asig, idx) in asignaciones" :key="asig.operador.id" :asig="asig"
                        @excluir-operador="excluirOperador(idx)" />
                </div>
            </template>

        </div>
    </div>
</template>

<script>
import { BoltIcon } from '@heroicons/vue/24/outline'
import PlanificacionClient from '../client/PlanificacionClient.js'

import PlanificacionAsignacion from '../components/planificacion/PlanificacionAsignacion.vue'
import PlanificacionResumen from '../components/planificacion/PlanificacionResumen.vue'
import PlanificacionOperadorCard from '../components/planificacion/PlanificacionOperadorCard.vue'
import PlanificacionMapeoRecetas from '../components/planificacion/PlanificacionMapeoRecetas.vue'
import PlanificacionView from '../components/planificacion/PlanificacionView.vue'
import Alertas from '../components/shared/Alertas.vue'
import { usePlanificacion } from '../composables/usePlanificacion.js'

export default {
    name: 'PlanificacionPage',

    components: {
        BoltIcon,
        PlanificacionAsignacion,
        PlanificacionResumen,
        PlanificacionOperadorCard,
        PlanificacionMapeoRecetas,
        PlanificacionView,
        Alertas
    },

    setup() {
        const planificacion = usePlanificacion()

        return {
            mensaje: planificacion.mensaje,
            mostrarMensaje: planificacion.mostrarMensaje,
            mensajeInline: planificacion.mensajeInline,
            mostrarMensajeInline: planificacion.mostrarMensajeInline,

            fechaSeleccionada: planificacion.fechaSeleccionada,
            asignaciones: planificacion.asignaciones,
            todasLasRecetas: planificacion.todasLasRecetas,
            gruposRecetaBackup: planificacion.gruposRecetaBackup,
            planificacionesGuardadas: planificacion.planificacionesGuardadas,
            categoriasRequeridas: planificacion.categoriasRequeridas,
            pedidosOrdenados: planificacion.pedidosOrdenados,
            materiaPrimaStock: planificacion.materiaPrimaStock,
            materialesStock: planificacion.materialesStock,

            totalRecetasGlobal: planificacion.totalRecetasGlobal,
            totalStemsGlobal: planificacion.totalStemsGlobal,

            distribuirAutomaticamenteBase: planificacion.distribuirAutomaticamenteBase,
            confirmarMapeoYPlanificarBase: planificacion.confirmarMapeoYPlanificarBase,
            excluirOperadorBase: planificacion.excluirOperadorBase,
            guardarTodasBase: planificacion.guardarTodasBase,

            cargarRecetasIniciales: planificacion.cargarRecetasInicialesBase,
            cargarPlanificacionesDelDia: planificacion.cargarPlanificacionesDelDiaBase
        }
    },

    data() {
        return {
            cargandoAuto: false,
            guardando: false,
            eliminandoPlanificaciones: false,
            mostrarMapeoWizard: false
        }
    },

    watch: {
        fechaSeleccionada: {
            immediate: true,
            handler() {
                this.cargarPlanificacionesDelDia()
            }
        }
    },

    async mounted() {
        await this.cargarRecetasIniciales()
    },

    methods: {
        async distribuirAutomaticamente() {
            this.cargandoAuto = true
            const puedeAbrir = await this.distribuirAutomaticamenteBase()
            if (puedeAbrir) {
                this.mostrarMapeoWizard = true
            } else {
                this.cargandoAuto = false
            }
        },

        async confirmarMapeoYPlanificar(payloadMapeo) {
            this.mostrarMapeoWizard = false
            await this.confirmarMapeoYPlanificarBase(payloadMapeo)
            this.cargandoAuto = false
        },

        excluirOperador(idx) {
            this.excluirOperadorBase(idx)
        },

        async guardarTodas() {
            this.guardando = true
            const exito = await this.guardarTodasBase()
            if (exito) {
                await this.cargarPlanificacionesDelDia()
            }
            this.guardando = false
        },

        async eliminarPlanificacionesDelDia() {
            this.eliminandoPlanificaciones = true

            const response = await PlanificacionClient.eliminarPlanificacionesPorFecha(this.fechaSeleccionada)
            if (response.success) {
                this.mostrarMensaje('exito', 'Planificaciones eliminadas correctamente.')
                this.planificacionesGuardadas = []
                this.asignaciones = []
            } else {
                this.mostrarMensaje('error', 'Error al eliminar las planificaciones')
            }

            this.eliminandoPlanificaciones = false
        },

        limpiarTodo() {
            this.asignaciones = []
            this.mostrarMensaje(null, '')
            this.mostrarMensajeInline(null, '')
            this.gruposRecetaBackup = []
            this.categoriasRequeridas = []
            this.pedidosOrdenados = []
            this.mostrarMapeoWizard = false
        }
    }
}
</script>
