import { UMBRAL_MINIMO_STOCK } from './stockAlerts.js'

export function normalizarCategoria(categoria) {
    return String(categoria || '').trim().toUpperCase()
}

function indexarRecetasPorId(todasLasRecetas = []) {
    if (todasLasRecetas instanceof Map) return todasLasRecetas
    const mapa = new Map()
    for (const r of (todasLasRecetas || [])) {
        if (r && r.id) {
            mapa.set(r.id, r)
        }
    }
    return mapa
}

function inicializarStockDisponible(materiaPrimaStock = [], materialesStock = []) {
    const infoMP = new Map()
    const restanteMP = new Map()

    for (const mp of (materiaPrimaStock || [])) {
        if (!mp || mp.id == null) continue
        const id = String(mp.id)
        const disponible = Math.max(0, Number(mp.cantidadTotal ?? mp.cantidad_total ?? 0) || 0)
        infoMP.set(id, {
            nombre: mp.variedad || 'Flor Desconocida',
            disponibleInicial: disponible
        })
        restanteMP.set(id, disponible)
    }

    const infoMat = new Map()
    const restanteMat = new Map()

    for (const mat of (materialesStock || [])) {
        if (!mat || mat.id == null) continue
        const id = String(mat.id)
        const disponible = Math.max(0, Number(mat.cantidad ?? mat.cantidadTotal ?? 0) || 0)
        infoMat.set(id, {
            nombre: mat.nombre || mat.descripcion || 'Material Desconocido',
            disponibleInicial: disponible
        })
        restanteMat.set(id, disponible)
    }

    return { infoMP, restanteMP, infoMat, restanteMat }
}

function copiarAsignacionRecetas(mapaCapacidad) {
    const copia = new Map()
    mapaCapacidad.forEach((rows, key) => {
        copia.set(key, rows.map(r => ({ ...r })))
    })
    return copia
}

function sumarConsumoReceta(receta, stems, reqMP, reqMat) {
    if (!receta || stems <= 0) return

    for (const mp of (receta.materiaPrima || [])) {
        const id = String(mp.id ?? mp.materiaPrimaId ?? '')
        const cantPorStem = Number(mp.cantidad) || 0
        if (!id || cantPorStem <= 0) continue
        const prev = reqMP.get(id) || { cantidad: 0 }
        prev.cantidad += stems * cantPorStem
        reqMP.set(id, prev)
    }

    for (const mat of (receta.materiales || [])) {
        const id = String(mat.id ?? mat.materialId ?? '')
        const cantPorStem = Number(mat.cantidad) || 0
        if (!id || cantPorStem <= 0) continue
        const prev = reqMat.get(id) || { cantidad: 0 }
        prev.cantidad += stems * cantPorStem
        reqMat.set(id, prev)
    }
}

function tieneStockSuficiente(reqMP, reqMat, restanteMP, restanteMat) {
    for (const [mpId, req] of reqMP.entries()) {
        if ((restanteMP.get(mpId) ?? 0) < req.cantidad) return false
    }
    for (const [matId, req] of reqMat.entries()) {
        if ((restanteMat.get(matId) ?? 0) < req.cantidad) return false
    }
    return true
}

// Filtra pedidos completos cubiertos por stock (priorizando atrasados sin partirlos)
export function evaluarPedidosCompletosPorStock({
    pedidosOrdenados = [],
    mapeoCategorias = {},
    todasLasRecetas = [],
    materiaPrimaStock = [],
    materialesStock = []
}) {
    const recetasMap = indexarRecetasPorId(todasLasRecetas)
    const { infoMP, restanteMP, infoMat, restanteMat } = inicializarStockDisponible(
        materiaPrimaStock,
        materialesStock
    )

    const nombreCategoriaOriginal = new Map()
    const capacidadMapeoActual = new Map()

    for (const [catOriginal, rows] of Object.entries(mapeoCategorias || {})) {
        const catKey = normalizarCategoria(catOriginal)
        if (!catKey) continue
        nombreCategoriaOriginal.set(catKey, catOriginal)
        const filasValidas = (rows || [])
            .filter(r => r && r.recetaId && (parseInt(r.stems) || 0) > 0)
            .map(r => ({
                recetaId: r.recetaId,
                capacity: parseInt(r.stems) || 0
            }))
        capacidadMapeoActual.set(catKey, filasValidas)
    }

    const pedidosPlanificables = []
    const stemsPlanificablesPorReceta = new Map()
    const coberturaPorCategoria = new Map()

    let pedidosOmitidosCount = 0
    let atrasadosCubiertos = 0

    for (const pedido of (pedidosOrdenados || [])) {
        const detalles = pedido.detalles || []
        if (!detalles.some(d => (parseInt(d.stems) || 0) > 0)) continue

        // Total de pedidos por categoría para el indicador de cobertura
        const categoriasEnEstePedido = new Set()
        for (const det of detalles) {
            const catKey = normalizarCategoria(det.categoria)
            if (!catKey) continue
            if (!nombreCategoriaOriginal.has(catKey)) {
                nombreCategoriaOriginal.set(catKey, det.categoria)
            }
            const entry = coberturaPorCategoria.get(catKey) || {
                totalPedidos: 0,
                cubiertosPedidos: 0
            }
            if (!categoriasEnEstePedido.has(catKey)) {
                entry.totalPedidos += 1
                categoriasEnEstePedido.add(catKey)
            }
            coberturaPorCategoria.set(catKey, entry)
        }

        // Simular consumo del pedido sobre copia temporal de cupos
        const capacidadTemp = copiarAsignacionRecetas(capacidadMapeoActual)
        const lineasResueltas = []
        const reqMPPedido = new Map()
        const reqMatPedido = new Map()
        let mapeoIncompleto = false

        for (const det of detalles) {
            const catKey = normalizarCategoria(det.categoria)
            let remainingStems = parseInt(det.stems) || 0
            if (remainingStems <= 0) continue

            const filasCat = capacidadTemp.get(catKey) || []
            if (!filasCat.length) {
                if (det.recetaOriginalId && recetasMap.has(det.recetaOriginalId)) {
                    const recObj = recetasMap.get(det.recetaOriginalId)
                    lineasResueltas.push({
                        pedido_id: pedido.id,
                        catKey,
                        receta_id: det.recetaOriginalId,
                        stems: remainingStems,
                        precio: Number(det.precio) || 0
                    })
                    sumarConsumoReceta(recObj, remainingStems, reqMPPedido, reqMatPedido)
                } else {
                    mapeoIncompleto = true
                }
                continue
            }

            for (let i = 0; i < filasCat.length && remainingStems > 0; i++) {
                const fila = filasCat[i]
                if (fila.capacity <= 0) continue
                const asignados = Math.min(remainingStems, fila.capacity)
                if (asignados > 0) {
                    const recObj = recetasMap.get(fila.recetaId)
                    lineasResueltas.push({
                        pedido_id: pedido.id,
                        catKey,
                        receta_id: fila.recetaId,
                        stems: asignados,
                        precio: Number(det.precio) || 0
                    })
                    sumarConsumoReceta(recObj, asignados, reqMPPedido, reqMatPedido)
                    fila.capacity -= asignados
                    remainingStems -= asignados
                }
            }

            if (remainingStems > 0) {
                const ultimaFila = filasCat[filasCat.length - 1]
                if (ultimaFila?.recetaId) {
                    const recObj = recetasMap.get(ultimaFila.recetaId)
                    lineasResueltas.push({
                        pedido_id: pedido.id,
                        catKey,
                        receta_id: ultimaFila.recetaId,
                        stems: remainingStems,
                        precio: Number(det.precio) || 0
                    })
                    sumarConsumoReceta(recObj, remainingStems, reqMPPedido, reqMatPedido)
                } else {
                    mapeoIncompleto = true
                }
            }
        }

        if (mapeoIncompleto) {
            pedidosOmitidosCount++
            continue
        }

        if (tieneStockSuficiente(reqMPPedido, reqMatPedido, restanteMP, restanteMat)) {
            reqMPPedido.forEach((req, mpId) => {
                restanteMP.set(mpId, Math.max(0, (restanteMP.get(mpId) ?? 0) - req.cantidad))
            })
            reqMatPedido.forEach((req, matId) => {
                restanteMat.set(matId, Math.max(0, (restanteMat.get(matId) ?? 0) - req.cantidad))
            })

            capacidadTemp.forEach((rows, key) => capacidadMapeoActual.set(key, rows))

            pedidosPlanificables.push({
                ...pedido,
                lineasResueltas
            })

            if (pedido.esAtrasado) atrasadosCubiertos++

            const catsCubiertasEnPedido = new Set()
            for (const linea of lineasResueltas) {
                if (!stemsPlanificablesPorReceta.has(linea.catKey)) {
                    stemsPlanificablesPorReceta.set(linea.catKey, new Map())
                }
                const mapaRec = stemsPlanificablesPorReceta.get(linea.catKey)
                mapaRec.set(linea.receta_id, (mapaRec.get(linea.receta_id) || 0) + linea.stems)

                const entryCat = coberturaPorCategoria.get(linea.catKey)
                if (entryCat && !catsCubiertasEnPedido.has(linea.catKey)) {
                    entryCat.cubiertosPedidos += 1
                    catsCubiertasEnPedido.add(linea.catKey)
                }
            }
        } else {
            pedidosOmitidosCount++
        }
    }

    const mapeoAjustado = {}
    stemsPlanificablesPorReceta.forEach((mapaRec, catKey) => {
        const catOriginal = nombreCategoriaOriginal.get(catKey) || catKey
        const filas = []
        mapaRec.forEach((stems, recetaId) => {
            if (stems > 0) {
                filas.push({ recetaId, stems })
            }
        })
        if (filas.length > 0) {
            mapeoAjustado[catOriginal] = filas
        }
    })

    const nuevosDetallesPedidos = []
    for (const ped of pedidosPlanificables) {
        for (const l of (ped.lineasResueltas || [])) {
            nuevosDetallesPedidos.push({
                pedido_id: l.pedido_id,
                receta_id: l.receta_id,
                stems: l.stems,
                precio: l.precio
            })
        }
    }

    const totalPedidos = pedidosPlanificables.length + pedidosOmitidosCount

    let estadoGlobal = 'cero'
    if (totalPedidos > 0 && pedidosPlanificables.length === totalPedidos) {
        estadoGlobal = 'completo'
    } else if (pedidosPlanificables.length > 0) {
        estadoGlobal = 'parcial'
    }

    const alertas = []

    if (estadoGlobal === 'completo') {
        const notaAtrasados = atrasadosCubiertos > 0
            ? ` (incluyendo ${atrasadosCubiertos} pedido(s) atrasado(s))`
            : ''
        alertas.push({
            tipo: 'exito',
            texto: `Stock suficiente: el inventario actual cubre el 100% de los ${totalPedidos} pedido(s) pendientes${notaAtrasados}.`
        })
    } else if (estadoGlobal === 'parcial') {
        alertas.push({
            tipo: 'warning',
            texto: `Stock parcial: alcanza únicamente para planificar ${pedidosPlanificables.length} de ${totalPedidos} pedido(s) completos. Quedarán ${pedidosOmitidosCount} pedido(s) pendientes.`
        })
    } else if (totalPedidos > 0) {
        alertas.push({
            tipo: 'error',
            texto: `Stock insuficiente: el inventario actual no alcanza para completar ningún pedido entero (${totalPedidos} pedido(s) en espera).`
        })
    }

    if (estadoGlobal !== 'cero') {
        const insumosBajoUmbral = []
        infoMP.forEach((meta, mpId) => {
            const finalCant = restanteMP.get(mpId) ?? meta.disponibleInicial
            if (finalCant < meta.disponibleInicial && finalCant < UMBRAL_MINIMO_STOCK) {
                insumosBajoUmbral.push(`${meta.nombre} (${finalCant} tallos restantes)`)
            }
        })
        infoMat.forEach((meta, matId) => {
            const finalCant = restanteMat.get(matId) ?? meta.disponibleInicial
            if (finalCant < meta.disponibleInicial && finalCant < UMBRAL_MINIMO_STOCK) {
                insumosBajoUmbral.push(`${meta.nombre} (${finalCant} uds restantes)`)
            }
        })

        if (insumosBajoUmbral.length > 0) {
            const muestra = insumosBajoUmbral.slice(0, 3).join(', ')
            const mas = insumosBajoUmbral.length > 3 ? ` y ${insumosBajoUmbral.length - 3} más` : ''
            alertas.push({
                tipo: 'info',
                texto: `Aviso de reabastecimiento: al ejecutar esta planificación, ${insumosBajoUmbral.length} insumo(s) quedarán bajo el umbral mínimo (${muestra}${mas}).`
            })
        }
    }

    const coberturaCategoriasObj = {}
    coberturaPorCategoria.forEach((val, key) => {
        coberturaCategoriasObj[key] = val
    })

    return {
        estadoGlobal,
        pedidosPlanificables,
        pedidosPlanificablesIds: pedidosPlanificables.map(p => p.id),
        mapeoAjustado,
        nuevosDetallesPedidos,
        coberturaPorCategoria: coberturaCategoriasObj,
        totalPedidos,
        alertas
    }
}
