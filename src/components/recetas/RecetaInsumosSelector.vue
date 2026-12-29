<template>
    <div class="panel selection-panel">
        <div class="selection-panel-header">
            <div>
                <h2>{{ config.titulo }}</h2>
                <p>{{ config.subtitulo }}</p>
            </div>

            <button type="button" class="btn-refresh inline-flex-center gap-6" :disabled="cargando"
                @click="$emit('actualizar')">
                <ArrowPathIcon class="icon-sm" :class="{ 'spin': cargando }" />
                {{ cargando ? 'Cargando...' : 'Actualizar' }}
            </button>
        </div>

        <div v-if="cargando" class="empty-state-card p-5">
            {{ config.textoCargando }}
        </div>

        <div v-else-if="items.length" class="selection-table-wrap">
            <table class="selection-table">
                <thead>
                    <tr>
                        <th>Sel.</th>
                        <th>{{ config.columnaPrincipal }}</th>
                        <th>Disponible</th>
                        <th>Cantidad</th>
                    </tr>
                </thead>

                <tbody>
                    <tr v-for="item in items" :key="item.id">
                        <td>
                            <input type="checkbox" :checked="esSeleccionado(item.id)"
                                @change="$emit('alternar', item, $event.target.checked)" />
                        </td>

                        <td>
                            <strong>{{ obtenerTituloFila(item) }}</strong>
                            <div class="row-subtitle">
                                {{ obtenerSubtituloFila(item) }}
                            </div>
                        </td>

                        <td>
                            {{ obtenerDisponible(item) }}
                        </td>

                        <td>
                            <input type="number" min="1" class="qty-input" :disabled="!esSeleccionado(item.id)"
                                :value="obtenerCantidad(item.id)"
                                @input="$emit('cantidad', item.id, $event.target.value)" />
                        </td>
                    </tr>
                </tbody>
            </table>
        </div>

        <div v-else class="empty-state-card p-5">
            {{ config.textoVacio }}
        </div>
    </div>
</template>

<script>
import { ArrowPathIcon } from '@heroicons/vue/24/outline'
import { formatearFechaVisual } from '../../utils/date.js'

const CONFIG_POR_TIPO = {
    material: {
        titulo: 'Materiales disponibles',
        subtitulo: 'Selecciona los materiales para la receta',
        columnaPrincipal: 'Nombre',
        textoCargando: 'Cargando materiales...',
        textoVacio: 'No hay materiales registrados'
    },
    materia_prima: {
        titulo: 'Materia prima disponible',
        subtitulo: 'Selecciona la materia prima para la receta',
        columnaPrincipal: 'Variedad',
        textoCargando: 'Cargando materia prima...',
        textoVacio: 'No hay materia prima registrada'
    }
}

export default {
    name: 'RecetaInsumosSelector',
    components: { ArrowPathIcon },

    props: {
        tipo: {
            type: String,
            required: true,
            validator: (value) => ['material', 'materia_prima'].includes(value)
        },
        items: {
            type: Array,
            default: () => []
        },
        seleccionados: {
            type: Array,
            default: () => []
        },
        cargando: {
            type: Boolean,
            default: false
        }
    },

    emits: ['alternar', 'cantidad', 'actualizar'],

    computed: {
        config() {
            return CONFIG_POR_TIPO[this.tipo] || CONFIG_POR_TIPO.material
        }
    },

    methods: {
        esSeleccionado(id) {
            return this.seleccionados.some(item => item.id === id)
        },

        obtenerCantidad(id) {
            const item = this.seleccionados.find(item => item.id === id)
            return item ? item.cantidad : 1
        },

        obtenerTituloFila(item) {
            return this.tipo === 'materia_prima' ? item.variedad : item.nombre
        },

        obtenerSubtituloFila(item) {
            if (this.tipo === 'materia_prima') {
                return `Fecha: ${formatearFechaVisual(item.fechaIngreso) || '-'}`
            }
            return item.descripcion || 'Sin descripción'
        },

        obtenerDisponible(item) {
            return this.tipo === 'materia_prima'
                ? (item.cantidadTotal ?? 0)
                : (item.cantidad ?? 0)
        }
    }
}
</script>

<style scoped>
.selection-panel-header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 12px;
    margin-bottom: 16px;
}

.selection-panel-header p {
    margin-top: 4px;
    color: var(--text-light);
}

.btn-refresh {
    border: none;
    border-radius: 10px;
    padding: 10px 14px;
    cursor: pointer;
    font-weight: 600;
    background: var(--primary-bg);
    color: var(--primary-dark);
    transition: background 0.2s ease;
}

.btn-refresh:hover:not(:disabled) {
    background: rgba(22, 163, 74, 0.15);
}

.selection-table-wrap {
    max-height: 420px;
    overflow: auto;
}

.selection-table {
    width: 100%;
    border-collapse: collapse;
}

.selection-table th,
.selection-table td {
    padding: 12px 10px;
    border-bottom: 1px solid var(--border-light);
    text-align: left;
}

.selection-table th {
    font-size: 14px;
    color: var(--text-light);
}

.row-subtitle {
    margin-top: 4px;
    font-size: 13px;
    color: var(--text-light);
}

.qty-input {
    width: 100px;
    padding: 8px;
    border-radius: 8px;
    border: 1px solid var(--border);
}
</style>
