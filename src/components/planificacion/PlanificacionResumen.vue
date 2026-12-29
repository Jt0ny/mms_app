<template>
	<div class="summary-card">
		<div>
			<span class="summary-label">Fecha planificada</span>
			<strong>{{ fechaSeleccionada }}</strong>
		</div>

		<div>
			<span class="summary-label">Distribución</span>
			<strong>
				{{ totalOperadores }} operador{{ totalOperadores !== 1 ? 'es' : '' }} —
				{{ totalRecetas }} receta{{ totalRecetas !== 1 ? 's' : '' }} —
				{{ totalStems }} tallos
			</strong>
		</div>

		<button class="btn btn-primary inline-flex-center gap-6" :disabled="guardando" @click="$emit('guardar')">
			<DocumentCheckIcon class="icon-sm" v-if="!guardando" />
			{{ guardando ? 'Guardando...' : 'Guardar todas las planificaciones' }}
		</button>

		<div v-if="balanceOperadores.length" class="balance-section col-span-full">
			<span class="summary-label">Balance de carga</span>
			<div v-for="op in balanceOperadores" :key="op.nombre" class="balance-row">
				<span class="balance-name font-semibold text-truncate">{{ op.nombre }}</span>
				<div class="progress-track md">
					<div class="progress-fill" :class="op.colorBarra"
						:style="{ width: op.porcentaje + '%' }">
					</div>
				</div>
				<span class="balance-info flex-align-center gap-4">
					{{ op.stems }} tallos ({{ op.porcentaje }}%)
					<CheckCircleIcon v-if="op.estado === 'balanceado'" class="icon-sm text-success" />
					<ExclamationTriangleIcon v-else-if="op.estado === 'aceptable'" class="icon-sm text-warning" />
					<XCircleIcon v-else class="icon-sm text-error" />
				</span>
			</div>
		</div>

		<Alertas :mensaje="mensajeInline" class="col-span-full mt-3" />
	</div>
</template>

<script>
import Alertas from '../shared/Alertas.vue'
import { DocumentCheckIcon, CheckCircleIcon, ExclamationTriangleIcon, XCircleIcon } from '@heroicons/vue/24/outline'

export default {
	name: 'PlanificacionResumen',
	components: {
		Alertas,
		DocumentCheckIcon, CheckCircleIcon, ExclamationTriangleIcon, XCircleIcon
	},
	props: {
		fechaSeleccionada: {
			type: String,
			required: true
		},
		totalOperadores: {
			type: Number,
			required: true
		},
		totalRecetas: {
			type: Number,
			required: true
		},
		totalStems: {
			type: Number,
			required: true
		},
		guardando: {
			type: Boolean,
			default: false
		},
		mensajeInline: {
			type: Object,
			default: () => ({ tipo: null, texto: '' })
		},
		asignaciones: {
			type: Array,
			default: () => []
		}
	},
	computed: {
		promedioStems() {
			if (!this.asignaciones.length) return 0
			return Math.round(this.totalStems / this.asignaciones.length)
		},
		balanceOperadores() {
			if (!this.asignaciones.length) return []
			return this.asignaciones.map(a => {
				const porcentaje = this.totalStems > 0
					? Math.round((a.stemsTotal / this.totalStems) * 100)
					: 0
				const desviacion = this.promedioStems > 0
					? Math.abs(a.stemsTotal - this.promedioStems) / this.promedioStems
					: 0
				let estado = 'balanceado'
				let colorBarra = 'success'
				if (desviacion >= 0.30) {
					estado = 'desbalanceado'
					colorBarra = 'danger'
				} else if (desviacion >= 0.15) {
					estado = 'aceptable'
					colorBarra = 'warning'
				}
				return {
					nombre: a.operador.nombre,
					stems: a.stemsTotal,
					porcentaje,
					estado,
					colorBarra
				}
			})
		}
	},
	emits: ['guardar']
}
</script>

<style scoped>
.summary-card {
	grid-template-columns: repeat(2, minmax(0, 1fr));
	align-items: start;
}

.summary-card>div {
	display: grid;
	gap: 6px;
}

.balance-section {
	display: flex;
	flex-direction: column;
	gap: 10px;
	margin-top: 4px;
}

.balance-row {
	display: grid;
	grid-template-columns: 120px 1fr auto;
	gap: 12px;
	align-items: center;
}

.balance-name {
	font-size: 13px;
	color: var(--text-h);
}

.balance-info {
	font-size: 12px;
	color: var(--text-light);
	white-space: nowrap;
}

@media (max-width: 1024px) {
	.summary-card {
		grid-template-columns: 1fr;
	}
}

@media (max-width: 768px) {
	.balance-row {
		grid-template-columns: 1fr;
		gap: 4px;
	}
}
</style>
