<template>
    <div>
        <form class="panel form-panel" @submit.prevent="$emit('guardar')">

            <h2>Datos de la receta</h2>

            <label>Nombre</label>

            <input class="form-input" :value="receta.nombre" type="text" placeholder="Ej. Ramo Primavera"
                @input="actualizar('nombre', $event.target.value)" required />

            <label>Categoría</label>
            <RecetaCategoria :modelValue="receta.categoria" :categorias="categorias"
                @update:modelValue=" actualizar('categoria', $event)" />

            <label>Instrucciones</label>

            <textarea class="form-input" rows="6" placeholder="Describe el armado de la receta" :value="receta.instrucciones"
                @input="actualizar('instrucciones', $event.target.value)" required />

            <div class="resume-box">
                <p><strong>{{ totalSeleccionados }}</strong> insumos seleccionados</p>
                <p><strong>{{ totalMateriales }}</strong> materiales y <strong>{{ totalMateriaPrima }}</strong> materias
                    primas</p>
            </div>

            <div class="actions">
                <button type="submit" class="btn btn-primary btn-block" :disabled="guardando">
                    {{ guardando ? 'Guardando...' : (receta.id ? 'Actualizar receta' : 'Guardar receta') }}
                </button>
                <button v-if="receta.id" type="button" class="btn btn-secondary btn-block" @click="$emit('cancelar')" :disabled="guardando">
                    Cancelar Edición
                </button>
            </div>

        </form>
    </div>
</template>

<script>
import RecetaCategoria from '../recetas/RecetaCategoria.vue'

export default {

    components: {
        RecetaCategoria
    },

    props: {

        receta: {
            type: Object,
            required: true,
            validator: (value) => {
                return value !== null && typeof value === 'object' && 'nombre' in value
            }
        },

        categorias: {
            type: Array,
            default: () => []
        },

        totalSeleccionados: {
            type: Number,
            default: 0
        },

        totalMateriales: {
            type: Number,
            default: 0
        },

        totalMateriaPrima: {
            type: Number,
            default: 0
        },

        guardando: {
            type: Boolean,
            default: false
        }
    },

    emits: [
        'actualizar-receta',
        'guardar',
        'cancelar'
    ],

    methods: {
        actualizar(campo, valor) {
            this.$emit('actualizar-receta', { ...this.receta, [campo]: valor })
        }
    }
}
</script>

<style scoped>
.form-panel {
    display: flex;
    flex-direction: column;
    gap: 14px;
}

.form-panel label {
    font-weight: 600;
    color: var(--text-h);
}


.form-panel textarea {
    resize: vertical;
    min-height: 140px;
}

.resume-box {
    padding: 14px;
    border-radius: 10px;
    background: var(--bg-secondary);
    border: 1px solid var(--border-light);
    display: flex;
    flex-direction: column;
    gap: 6px;
}


.actions {
    display: flex;
    flex-direction: column;
    gap: 8px;
    width: 100%;
}
</style>