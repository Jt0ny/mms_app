import { ref, computed } from 'vue'
import PlanificacionClient from '../client/PlanificacionClient.js'
import PlanificacionAlgoritmo from '../client/PlanificacionAlgoritmo.js'
import { DURACION_EXITO } from '../utils/alertTimes.js'
import { useCatalogos } from './useCatalogos.js'
import { useMensajes } from './useMensajes.js'
import { obtenerFechaHoy } from '../utils/date.js'

export function usePlanificacion() {
    const { mensaje, mostrarMensaje, mensajeInline, mostrarMensajeInline } = useMensajes()
    const catalogos = useCatalogos()

    const fechaSeleccionada = ref(obtenerFechaHoy())
    const asignaciones = ref([])
    const todasLasRecetas = ref([])
    const gruposRecetaBackup = ref([])
    const planificacionesGuardadas = ref([])
    const operadoresActivos = ref([])
    const categoriasRequeridas = ref([])

    const pedidosOrdenados = ref([])
    const materiaPrimaStock = ref([])
    const materialesStock = ref([])
    const evaluacionConfirmada = ref(null)

    const totalRecetasGlobal = computed(() =>
        asignaciones.value.reduce((acc, a) => acc + a.recetas.length, 0)
    )
    const totalStemsGlobal = computed(() =>
        asignaciones.value.reduce((acc, a) => acc + a.stemsTotal, 0)
    )

    async function distribuirAutomaticamenteBase() {
        asignaciones.value = []
        gruposRecetaBackup.value = []
        categoriasRequeridas.value = []
        pedidosOrdenados.value = []
        evaluacionConfirmada.value = null
        mostrarMensajeInline(null, '')

        try {
            const [agrupacion, recetasRes, mpRes, matRes] = await Promise.all([
                PlanificacionAlgoritmo.obtenerPedidosAgrupadosPorCategoria(fechaSeleccionada.value),
                catalogos.obtenerRecetas(true),
                catalogos.obtenerMateriaPrima(true),
                catalogos.obtenerMateriales(true)
            ])

            const categorias = agrupacion?.categorias ?? []
            const ordenados = agrupacion?.pedidosOrdenados ?? []

            if (!categorias.length || !ordenados.length) {
                mostrarMensaje('error', `No hay pedidos pendientes para el ${fechaSeleccionada.value}.`)
                return false
            }

            if (recetasRes?.success !== false) {
                todasLasRecetas.value = recetasRes?.data ?? []
            }
            materiaPrimaStock.value = mpRes?.success !== false ? (mpRes?.data ?? []) : []
            materialesStock.value = matRes?.success !== false ? (matRes?.data ?? []) : []

            categoriasRequeridas.value = categorias
            pedidosOrdenados.value = ordenados
            return true
        } catch (err) {
            console.error('Error al iniciar distribución:', err)
            mostrarMensaje('error', 'Error al obtener pedidos o inventario. Intenta de nuevo.')
            return false
        }
    }

    async function confirmarMapeoYPlanificarBase(payloadMapeo) {
        try {
            const mapeoAjustado = payloadMapeo?.mapeoAjustado || payloadMapeo
            const evaluacion = payloadMapeo?.evaluacion || null

            const responseOp = await catalogos.obtenerOperadores()
            const operadores = responseOp?.data ?? []

            if (!operadores || !operadores.length) {
                mostrarMensaje('error', 'No hay operadores disponibles.')
                return false
            }
            operadoresActivos.value = operadores
            evaluacionConfirmada.value = evaluacion

            const pedidosAIncluir = evaluacion?.pedidosPlanificables || pedidosOrdenados.value

            const resultado = PlanificacionAlgoritmo.asignarYDistribuir(
                pedidosAIncluir,
                mapeoAjustado,
                todasLasRecetas.value,
                operadoresActivos.value
            )

            asignaciones.value = resultado.asignaciones
            gruposRecetaBackup.value = resultado.gruposRecetaBackup

            if (evaluacion?.estadoGlobal === 'parcial') {
                mostrarMensaje(
                    'warning',
                    `Planificación parcial: se distribuyeron ${evaluacion.pedidosPlanificables.length} de ${evaluacion.totalPedidos} pedido(s) completos entre ${asignaciones.value.length} operador(es).`,
                    7000
                )
            } else {
                mostrarMensaje(
                    'exito',
                    `Distribución lista: ${resultado.gruposRecetaBackup.length} receta(s) de producción distribuidas entre ${asignaciones.value.length} operador(es) según la cantidad de tallos.`,
                    6000
                )
            }
            return true
        } catch (err) {
            console.error('Error al distribuir:', err)
            mostrarMensaje('error', 'Error al distribuir carga entre operadores.')
            return false
        }
    }

    function excluirOperadorBase(idx) {
        const asig = asignaciones.value[idx]
        if (!asig || !asig.operador) return

        operadoresActivos.value = operadoresActivos.value.filter(op => op.id !== asig.operador.id)

        if (operadoresActivos.value.length === 0) {
            mostrarMensaje('error', 'No puedes excluir a todos los operadores. Al menos uno debe quedar.')
            operadoresActivos.value.push(asig.operador)
            return
        }

        try {
            asignaciones.value = PlanificacionAlgoritmo.redistribuirCarga(operadoresActivos.value, gruposRecetaBackup.value)
            mostrarMensaje('exito', `Operador ${asig.operador.nombre} excluido. Carga redistribuida equitativamente.`)
        } catch (error) {
            console.error('Error al redistribuir', error)
            mostrarMensaje('error', 'Error al redistribuir la carga.')
        }
    }

    async function guardarTodasBase() {
        const validas = asignaciones.value.filter(a => a.recetas.length > 0)
        mostrarMensajeInline(null, '')

        try {
            const resultado = await PlanificacionAlgoritmo.crearPlanificacionesMasivas(
                validas.map(a => ({
                    operador: a.operador,
                    recetas: a.recetas.map(r => ({
                        recetaId: r.recetaId,
                        nombre: r.nombre,
                        cantidad: parseInt(r.cantidad) || 1
                    })),
                    pedidosAsignados: a.pedidosAsignados || [],
                    stemsTotal: a.stemsTotal
                })),
                fechaSeleccionada.value,
                evaluacionConfirmada.value
            )

            if (resultado.success && resultado.fallidos.length === 0) {
                mostrarMensaje('exito', 'Todas las planificaciones se han guardado correctamente', DURACION_EXITO)
                asignaciones.value = []
                gruposRecetaBackup.value = []
                categoriasRequeridas.value = []
                pedidosOrdenados.value = []
                evaluacionConfirmada.value = null
                return true
            } else {
                if (resultado.code === 'STOCK_INSUFICIENTE') {
                    mostrarMensajeInline(
                        'error',
                        'El inventario cambió antes de guardar y ya no cubre la planificación. Vuelve a distribuir para actualizar al stock disponible.',
                        0
                    )
                } else {
                    const nombres = resultado.fallidos.map(f => `${f.nombre}: ${f.motivo}`).join(' · ')
                    mostrarMensajeInline(
                        'error',
                        nombres || resultado.error || 'No se pudieron guardar las planificaciones.',
                        0
                    )
                }
                return false
            }
        } catch (err) {
            console.error('Error al guardar planificaciones:', err)
            mostrarMensajeInline('error', 'Error al guardar. Intenta de nuevo.')
            return false
        }
    }

    async function cargarRecetasInicialesBase() {
        const response = await catalogos.obtenerRecetas()
        if (response?.success === false) {
            console.warn('No se pudieron cargar las recetas para el selector:', response.error)
            todasLasRecetas.value = []
        } else {
            todasLasRecetas.value = response?.data ?? []
        }
    }

    async function cargarPlanificacionesDelDiaBase() {
        planificacionesGuardadas.value = []
        asignaciones.value = []

        const response = await PlanificacionClient.obtenerPlanificacionesPorFecha(fechaSeleccionada.value)
        if (response?.success === false) {
            mostrarMensaje('error', 'Error al cargar las planificaciones guardadas')
        } else {
            planificacionesGuardadas.value = response?.data ?? []
        }
    }

    return {
        mensaje,
        mostrarMensaje,
        mensajeInline,
        mostrarMensajeInline,

        fechaSeleccionada,
        asignaciones,
        todasLasRecetas,
        gruposRecetaBackup,
        planificacionesGuardadas,
        categoriasRequeridas,
        pedidosOrdenados,
        materiaPrimaStock,
        materialesStock,
        evaluacionConfirmada,

        totalRecetasGlobal,
        totalStemsGlobal,

        distribuirAutomaticamenteBase,
        confirmarMapeoYPlanificarBase,
        excluirOperadorBase,
        guardarTodasBase,

        cargarRecetasInicialesBase,
        cargarPlanificacionesDelDiaBase
    }
}
