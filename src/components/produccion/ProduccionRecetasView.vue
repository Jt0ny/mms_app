<template>
    <div class="data-card stretch-height recetas-view-container">
        <h2>Recetas de Producción</h2>
        <p>Lista de recetas utilizadas en la producción diaria.</p>

        <div class="mb-4">
            <input class="filter-input" v-model="query" placeholder="Buscar por nombre o categoría" />
        </div>

        <Alertas :mensaje="mensaje" />

        <div v-if="!filteredRecetas.length && !error && !cargando" class="empty-state-card text-light">
            {{ recetas.length ? 'No se encontraron recetas.' : 'No hay recetas registradas.' }}
        </div>

        <div v-else-if="filteredRecetas.length" class="data-card-content no-pad custom-scrollbar">
            <ul class="receta-list">
                <li v-for="receta in filteredRecetas" :key="receta.id" class="data-card p-5">
                    <div class="receta-head">
                        <h3 class="receta-nombre">{{ receta.nombre }}</h3>
                        <span class="badge badge-gray">{{ receta.categoria }}</span>
                    </div>

                    <p class="receta-instrucciones" v-if="receta.instrucciones">{{ receta.instrucciones }}</p>

                    <div v-if="(receta.materiales || []).length" class="ingrediente-list">
                        <h4>Materiales</h4>
                        <ul>
                            <li v-for="m in receta.materiales" :key="m.id || m.nombre">
                                <strong>{{ m.nombre || m.descripcion || '—' }}</strong>
                                - {{ (m.cantidad !== undefined && m.cantidad !== null) ? m.cantidad : 1 }}
                                unidad(es)
                            </li>
                        </ul>
                    </div>
                    <div v-if="(receta.materiaPrima || []).length" class="ingrediente-list">
                        <h4>Materia prima</h4>
                        <ul>
                            <li v-for="mp in receta.materiaPrima" :key="mp.id || mp.nombre">
                                <strong>{{ mp.nombre || mp.variedad || '—' }}</strong>
                                - {{ (mp.cantidad !== undefined && mp.cantidad !== null) ? mp.cantidad : 1 }}
                                unidad(es)
                            </li>
                        </ul>
                    </div>

                    <button class="btn btn-primary btn-block mt-3" :disabled="isCompletada(receta.id)" type="button"
                        @click="emitirAccion(receta)">
                        {{ obtenerContadorTexto(receta.id) }}
                    </button>
                </li>
            </ul>
        </div>
    </div>
</template>

<script>
import { useCatalogos } from '../../composables/useCatalogos.js'
import { useMensajes } from '../../composables/useMensajes.js'
import Alertas from '../shared/Alertas.vue'

export default {
    name: 'ProduccionRecetasView',
    components: { Alertas },
    setup() {
        const catalogos = useCatalogos()
        const { mensaje, mostrarMensaje } = useMensajes()
        return { catalogos, mensaje, mostrarMensaje }
    },
    props: {
        contadorPorReceta: {
            type: Object,
            default: () => ({})
        },
        recetasFiltradas: {
            type: Array,
            default: null
        }
    },
    emits: ['accion-receta'],


    data() {
        return {
            recetas: [],
            cargando: false,
            error: null,
            query: ''
        }
    },

    computed: {

        filteredRecetas() {
            let base = this.recetas
            if (Array.isArray(this.recetasFiltradas)) {
                base = this.recetas.filter(r => this.recetasFiltradas.includes(r.id))
            }
            const q = String(this.query || '').trim().toLowerCase()
            if (!q) return base
            return base.filter(r => {
                const nombre = String(r?.nombre || '').toLowerCase()
                const categoria = String(r?.categoria || '').toLowerCase()
                return nombre.includes(q) || categoria.includes(q)
            })
        }
    },

    mounted() {
        this.buscarRecetas()
    },

    methods: {
        emitirAccion(receta) {
            this.$emit('accion-receta', { receta })
        },

        obtenerContadorTexto(recetaId) {
            const estado = this.contadorPorReceta?.[recetaId]
            if (!estado) return 0
            return `${estado.actual} / ${estado.total}`
        },

        isCompletada(recetaId) {
            const estado = this.contadorPorReceta?.[recetaId]
            if (!estado) return false
            return estado.actual >= estado.total && estado.total > 0
        },

        async buscarRecetas() {
            this.cargando = true
            this.error = null


            const loadingTimer = setTimeout(() => {
                if (this.cargando) this.mostrarMensaje('info', 'Cargando recetas...', 0)
            }, 200)//

            try {
                const data = await this.catalogos.obtenerRecetas()
                if (data?.success === false) {
                    throw data.error || new Error('Error al cargar recetas')
                }
                this.recetas = data?.success !== undefined ? (data.data || []) : (data || [])
            } catch (err) {
                console.error('Error fetching recetas:', err)
                this.error = 'Error al cargar recetas'
                this.recetas = []
                this.mostrarMensaje('error', 'Error al cargar recetas', 0)
            } finally {
                clearTimeout(loadingTimer)
                this.cargando = false
                if (!this.error) this.mostrarMensaje(null, '', 0)
            }
        }
    }
}

</script>

<style scoped>
.recetas-view-container {
    padding: 24px;
    border-radius: 18px;
}

.filter-input {
    width: 100%;
}

.receta-list {
    list-style: none;
    padding: 0 8px 0 0;
    margin: 0;
    display: grid;
    gap: 12px;
}

.receta-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px
}

.receta-nombre {
    margin: 0
}

.receta-instrucciones {
    margin-top: 8px;
    color: var(--text-light);
    white-space: pre-wrap;
    word-break: break-word;
}

.ingrediente-list h4 {
    margin: 10px 0 6px;
    font-size: 14px;
}

.ingrediente-list ul {
    margin: 0;
    padding-left: 18px;
}

.ingrediente-list li {
    margin-bottom: 6px;
    color: var(--text);
}
</style>