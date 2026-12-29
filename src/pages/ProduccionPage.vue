<template>
    <div class="page-container produccion-page">
        <div class="page-content-wrap">
            <div class="page-header">
                <div>
                    <h1 class="page-title">Producción diaria</h1>
                    <p v-if="operadorNombre" class="page-subtitle">
                        Planificación de <strong>{{ operadorNombre }}</strong>
                        <span v-if="planificacionFecha"> — {{ planificacionFecha }}</span>
                    </p>
                </div>

                <div v-if="cargandoPlanificacion" class="badge badge-cargando">Cargando planificación...</div>
                <div v-else-if="sinPlanificacion" class="badge badge-warning">Sin planificación asignada hoy</div>
                <div v-else-if="recetasPlanificadasIds" class="badge badge-success">
                    {{ recetasPlanificadasIds.length }} receta(s) asignadas
                </div>
            </div>

            <Alertas :mensaje="mensaje" />

            <div class="page-grid page-grid-produccion">
                <ProduccionForm :guardando="guardando" :ultima-guardada="ultimaGuardada"
                    :categorias-permitidas="categoriasRecetasAsignadas" :cantidades-externas="cantidadesExternas"
                    :limites-por-categoria="limitesPorCategoria" @guardar="guardarProduccion"
                    @notificar="mostrarMensaje($event.tipo, $event.texto, $event.duracion)"
                    @cantidad-cambiada="sincronizarContadorReceta" />

                <div v-if="sinPlanificacion && !cargandoPlanificacion" class="empty-state-card">
                    <span class="sin-plan-icon flex-center">
                        <ClipboardDocumentListIcon class="icon-xl text-light" />
                    </span>
                    <p>No tienes recetas asignadas para hoy.</p>
                    <span class="sin-plan-sub">El supervisor debe asignarte una planificación desde la sección
                        de <strong>Planificación</strong>.</span>
                </div>

                <ProduccionRecetasView v-else :contador-por-receta="contadorRecetaPorId"
                    :recetas-filtradas="recetasPlanificadasIds" @accion-receta="manejarAccionReceta" />
            </div>
        </div>
    </div>
</template>

<script>
import Alertas from '../components/shared/Alertas.vue'
import ProduccionForm from '../components/produccion/ProduccionForm.vue'
import ProduccionClient from '../client/ProduccionClient'
import DashboardClient from '../client/DashboardClient.js'
import ProduccionRecetasView from '../components/produccion/ProduccionRecetasView.vue'
import { ClipboardDocumentListIcon } from '@heroicons/vue/24/outline'
import { useCatalogos } from '../composables/useCatalogos.js'
import { useMensajes } from '../composables/useMensajes.js'
import { useAuth } from '../composables/useAuth.js'
import { obtenerFechaHoy } from '../utils/date.js'
import { usePlanificacionOperador } from '../composables/usePlanificacionOperador.js'
import { useContadorRecetas } from '../composables/useContadorRecetas.js'

export default {
    components: {
        ProduccionForm,
        Alertas,
        ProduccionRecetasView,
        ClipboardDocumentListIcon
    },

    setup() {
        const { mensaje, mostrarMensaje } = useMensajes()
        const { usuarioId, usuarioNombre } = useAuth()
        const catalogos = useCatalogos()

        const planificacionOperador = usePlanificacionOperador()
        const contadorRecetas = useContadorRecetas()

        return {
            mensaje, mostrarMensaje,
            operadorId: usuarioId, operadorNombre: usuarioNombre,
            catalogos,
            recetasPlanificadasIds: planificacionOperador.recetasPlanificadasIds,
            planificacionFecha: planificacionOperador.planificacionFecha,
            cargandoPlanificacion: planificacionOperador.cargandoPlanificacion,
            sinPlanificacion: planificacionOperador.sinPlanificacion,
            planificacionActual: planificacionOperador.planificacionActual,
            cargarPlanificacionBase: planificacionOperador.cargarPlanificacion,
            contadorRecetaPorId: contadorRecetas.contadorRecetaPorId,
            categoriasRecetasAsignadas: contadorRecetas.categoriasRecetasAsignadas,
            recetaCategoriaMap: contadorRecetas.recetaCategoriaMap,
            cantidadesExternas: contadorRecetas.cantidadesExternas,
            limitesPorCategoria: contadorRecetas.limitesPorCategoria,
            inicializarContadores: contadorRecetas.inicializarContadores,
            manejarAccionRecetaBase: contadorRecetas.manejarAccionReceta,
            sincronizarContadorReceta: contadorRecetas.sincronizarContadorReceta,
            resetearContadores: contadorRecetas.resetearContadores
        }
    },

    data() {
        return {
            guardando: false,
            ultimaGuardada: null,
            producciones: []
        }
    },



    watch: {
        operadorId: {
            immediate: true,
            async handler(newVal, oldVal) {
                if (!newVal) return
                this.resetearContadores()

                // Cargar producciones antes de la planificación para actualizar el avance
                await this.cargarProducciones()
                await this.cargarPlanificacion()
            }
        }
    },

    methods: {
        async cargarPlanificacion() {
            const planificacion = await this.cargarPlanificacionBase(this.operadorId)

            const responseRecetas = await this.catalogos.obtenerRecetas()
            const todasLasRecetas = responseRecetas?.success !== undefined ? (responseRecetas.data || []) : (responseRecetas || [])
            const hoy = obtenerFechaHoy()
            const produccionesHoy = this.producciones.filter(p => p.fecha === hoy)

            this.inicializarContadores(
                planificacion,
                produccionesHoy,
                todasLasRecetas,
                this.operadorId
            )
        },

        async guardarProduccion(payload) {
            this.guardando = true

            payload.operadorId = this.operadorId

            const check = await ProduccionClient.existeProduccion(payload.operadorId, payload.fecha);
            if (check.success && check.existe) {
                this.mostrarMensaje('error', 'Ya has registrado la producción para el día de hoy.', 0);
                this.guardando = false;
                return;
            }

            const response = await ProduccionClient.agregarProduccion(payload)

            if (response.success) {
                this.mostrarMensaje('exito', 'Producción registrada correctamente')

                this.ultimaGuardada = new Date().toISOString()
                await this.cargarProducciones()

                try {
                    await DashboardClient.autoCompletarPedidos(obtenerFechaHoy())
                } catch (e) {
                    console.error('Error al evaluar pedidos:', e)
                }
            } else {
                const errorMsg = typeof response.error === 'string' ? response.error : 'No se pudo guardar la producción';
                this.mostrarMensaje('error', errorMsg, 0)
            }

            this.guardando = false
        },

        async cargarProducciones() {
            const response = await ProduccionClient.obtenerProducciones()
            if (response.success) {
                this.producciones = response.data ?? []
            } else {
                this.producciones = []
                this.mostrarMensaje('error', 'Error al cargar la producción', 0)
            }
        },



        manejarAccionReceta(payload) {
            this.manejarAccionRecetaBase(payload?.receta)
        }
    }
}
</script>

<style scoped>
.sin-plan-icon {
    font-size: 48px;
    line-height: 1;
}

.sin-plan-sub {
    color: var(--text-light);
    font-weight: 400;
    font-size: 14px;
}

@media (min-width: 1025px) {
    .page-grid-produccion {
        grid-template-columns: minmax(0, 1.45fr) minmax(0, 0.85fr);
    }
}
</style>