export const UMBRAL_MINIMO_STOCK = 100;

export function clasificarEstadoStock(cantidad, umbral = UMBRAL_MINIMO_STOCK) {
    const cant = Number(cantidad) || 0;
    if (cant <= 0) {
        return {
            estado: 'agotado',
            label: 'Agotado',
            badgeClass: 'badge-danger'
        };
    }
    if (cant < umbral) {
        return {
            estado: 'bajo',
            label: 'Stock Bajo',
            badgeClass: 'badge-warning'
        };
    }
    return {
        estado: 'optimo',
        label: 'Óptimo',
        badgeClass: 'badge-success'
    };
}

export function construirAlertaStockCritico(
    items,
    {
        campoCantidad = 'cantidad',
        umbral = UMBRAL_MINIMO_STOCK,
        etiquetaItem = 'insumo(s)',
        etiquetaUnidad = 'unidades'
    } = {}
) {
    if (!Array.isArray(items) || !items.length) return null;
    const bajoStock = items.filter((item) => Number(item?.[campoCantidad] || 0) < umbral);
    if (bajoStock.length === 0) return null;

    return {
        tipo: 'warning',
        texto: `Alerta de stock: ${bajoStock.length} ${etiquetaItem} se encuentran por debajo del umbral mínimo permitido (${umbral} ${etiquetaUnidad}).`
    };
}
