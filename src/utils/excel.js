import * as XLSX from 'xlsx'
import { obtenerFechaHoy } from './date.js'

export async function leerExcel(file, options = { defval: '' }) {
    const data = await file.arrayBuffer()
    const workbook = XLSX.read(data, { type: 'array' })
    const sheet = workbook.Sheets[workbook.SheetNames[0]]
    const rawData = XLSX.utils.sheet_to_json(sheet, options)

    if (!rawData || !rawData.length) {
        throw new Error('El archivo está vacío o es inválido')
    }
    return rawData
}

export function normalizarClaves(fila) {
    const norm = {}
    Object.keys(fila).forEach(key => {
        norm[key.toLowerCase().replace(/\s+/g, '')] = fila[key]
    })
    return norm
}

// Extrae líneas de venta desde matriz Excel (formato BILL / SHIP CUSTOMER)
export function procesarDatosVentas(matriz) {
    const resultados = []
    let filaCategorias = -1
    let filaColumnas = -1

    // 1. Localizar fila de encabezados
    for (let i = 0; i < matriz.length; i++) {
        const fila = matriz[i]
        if (!Array.isArray(fila)) continue
        const cellsUpper = fila.map(c => String(c || '').toUpperCase())
        const tieneBill = cellsUpper.some(c => c.includes('BILL CUSTOMER'))
        const tieneShip = cellsUpper.some(c => c.includes('SHIP CUSTOMER'))
        if (tieneBill && tieneShip) {
            filaCategorias = i - 1
            filaColumnas = i
            break
        }
    }

    if (filaCategorias === -1 || filaColumnas === -1) {
        throw new Error('Formato de archivo inválido. No se encontraron los encabezados "BILL CUSTOMER" y "SHIP CUSTOMER". Asegúrate de usar el formato Excel de ventas estándar.')
    }

    // 2. Mapear subcolumnas STEMS y SALES por categoría
    const rowCategorias = matriz[filaCategorias]
    const rowSubColumnas = matriz[filaColumnas]
    const columnasCategoria = []
    let categoriaActual = ''

    const startIndex = 3

    for (let j = startIndex; j < rowCategorias.length; j++) {
        if (rowCategorias[j] && String(rowCategorias[j]).trim() !== '') {
            categoriaActual = String(rowCategorias[j]).trim()
        }
        const subColumna = String(rowSubColumnas[j] || '').toUpperCase()
        if (subColumna === 'STEMS' && categoriaActual.toUpperCase() !== 'TOTALS') {
            let existing = columnasCategoria.find(c => c.categoria === categoriaActual)
            if (!existing) {
                existing = { categoria: categoriaActual }
                columnasCategoria.push(existing)
            }
            existing.indiceStems = j
        }
        if (subColumna === 'SALES' && categoriaActual.toUpperCase() !== 'TOTALS') {
            let existing = columnasCategoria.find(c => c.categoria === categoriaActual)
            if (!existing) {
                existing = { categoria: categoriaActual }
                columnasCategoria.push(existing)
            }
            existing.indiceSales = j
        }
    }

    // 3. Extraer filas válidas omitiendo encabezados y totales
    const fechaHoy = obtenerFechaHoy()

    for (let i = filaColumnas + 1; i < matriz.length; i++) {
        const fila = matriz[i]
        const billCustomer = String(fila[0] || '').trim()
        const shipCustomer = String(fila[2] || '').trim()

        if (!billCustomer || billCustomer === 'TOTALS' || billCustomer === 'BILL CUSTOMER') {
            continue
        }

        columnasCategoria.forEach(map => {
            if (map.indiceStems === undefined) return

            let stems = parseInt(String(fila[map.indiceStems] || '0').replace(/\s+/g, ''), 10)
            if (isNaN(stems)) {
                stems = 0
            }

            let precioCategoria = 0
            if (map.indiceSales !== undefined) {
                precioCategoria = parseFloat(String(fila[map.indiceSales] || '0').replace(/[^0-9.-]+/g, ''))
                if (isNaN(precioCategoria)) precioCategoria = 0
            }

            if (stems > 0) {
                resultados.push({
                    clienteFacturacion: billCustomer,
                    clienteEnvio: shipCustomer,
                    categoria: map.categoria,
                    stems,
                    fechaIngreso: fechaHoy,
                    precio: precioCategoria
                })
            }
        })
    }

    return resultados
}
