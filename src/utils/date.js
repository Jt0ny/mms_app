export function obtenerFechaHoy() {
    const fecha = new Date()
    const fechaLocal = new Date(fecha.getTime() - fecha.getTimezoneOffset() * 60000)
    return fechaLocal.toISOString().slice(0, 10)
}

// YYYY-MM-DD a DD/MM/YYYY 
export function formatearFechaVisual(fechaStr) {
    if (!fechaStr) return ''
    const parts = String(fechaStr).split('-')
    if (parts.length === 3) {
        return `${parts[2]}/${parts[1]}/${parts[0]}`
    }
    return fechaStr
}
