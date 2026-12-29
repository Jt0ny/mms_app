<template>
	<div class="operadores-panel">
		<div class="operadores-header">
			<div>
				<h2>{{ asig.operador.nombre }}</h2>
				<p>{{ asig.stemsTotal }} tallos asignados</p>
			</div>
			<div class="header-actions">
				<span class="operador-rol">Operador</span>
				<button class="btn-excluir" title="Excluir operador de la distribución" type="button" @click="$emit('excluir-operador')">
					<XMarkIcon class="icon-sm" />
				</button>
			</div>
		</div>

		<div class="operadores-body">
			<div class="summary-recetas-col">
				<span class="summary-label">Recetas ({{ asig.recetas.length }})</span>

				<span v-if="!asig.recetas.length" class="summary-none">Sin recetas asignadas</span>

				<table v-else class="recetas-tabla">
					<thead>
						<tr>
							<th>Receta</th>
							<th>Categoría</th>
							<th class="text-right">Tallos</th>
						</tr>
					</thead>
					<tbody>
						<tr v-for="r in asig.recetas" :key="r.recetaId">
							<td class="receta-nombre-cell">{{ r.nombre }}</td>
							<td class="receta-cat-cell">{{ r.categoria || '—' }}</td>
							<td class="cantidad-cell text-right">{{ r.cantidad }}</td>
						</tr>
					</tbody>
				</table>
			</div>

			<div class="summary-pedidos-col">
				<span class="summary-label">Pedidos Atendidos ({{ asig.pedidosAsignados ? asig.pedidosAsignados.length : 0
				}})</span>
				<span v-if="!asig.pedidosAsignados || !asig.pedidosAsignados.length" class="summary-none">Sin pedidos
					asignados</span>
				<div v-else class="pedidos-tabla-wrapper custom-scrollbar">
					<table class="pedidos-tabla">
						<thead>
							<tr>
								<th>Pedido</th>
								<th>Cliente</th>
								<th>Categoría</th>
								<th class="text-right">Tallos</th>
							</tr>
						</thead>
						<tbody>
							<tr v-for="p in asig.pedidosAsignados" :key="p.pedidoId + '-' + p.categoria">
								<td class="pedido-id-cell">#{{ p.pedidoId.length > 8 ? p.pedidoId.substring(0, 8) :
									p.pedidoId }}</td>
								<td class="pedido-cliente-cell">{{ p.cliente }}</td>
								<td class="pedido-categoria-cell">{{ p.categoria || '—' }}</td>
								<td class="pedido-stems-cell text-right">{{ p.stems }}</td>
							</tr>
						</tbody>
					</table>
				</div>
			</div>
		</div>
	</div>
</template>

<script>
import { XMarkIcon } from '@heroicons/vue/24/outline'

export default {
	name: 'PlanificacionOperadorCard',
	components: {
		XMarkIcon
	},
	props: {
		asig: {
			type: Object,
			required: true,
			validator: (value) => {
				return value !== null && typeof value === 'object' && 'operador' in value && Array.isArray(value.recetas)
			}
		}
	},
	emits: ['excluir-operador']
}
</script>

<style scoped>
.operadores-panel {
	display: flex;
	flex-direction: column;
	border-radius: 20px;
	background: linear-gradient(180deg, var(--bg) 0%, var(--bg-secondary) 100%);
	box-shadow: 0 18px 40px rgba(15, 23, 42, 0.08);
	overflow: hidden;
}

.operadores-header {
	background: var(--primary);
	color: white;
	padding: 16px 24px;
	display: flex;
	justify-content: space-between;
	align-items: center;
	border-bottom: 3px solid rgba(0, 0, 0, 0.1);
}

.operadores-body {
	padding: 24px;
	display: flex;
	flex-direction: column;
	gap: 18px;
}

.operadores-header h2 {
	margin: 0;
	font-size: 16px;
	font-weight: 700;
	letter-spacing: -0.02em;
}

.operadores-header p {
	margin: 4px 0 0;
	font-size: 12px;
	opacity: 0.9;
	font-weight: 500;
}

.operador-rol {
	display: inline-flex;
	width: fit-content;
	padding: 5px 10px;
	border-radius: 999px;
	background: rgba(255, 255, 255, 0.2);
	color: white;
	font-size: 11px;
	font-weight: 600;
	text-transform: uppercase;
	letter-spacing: 0.5px;
	flex-shrink: 0;
}

.btn-excluir {
	background: transparent;
	color: rgba(255, 255, 255, 0.7);
	border: none;
	border-radius: 50%;
	width: 26px;
	height: 26px;
	font-size: 14px;
	cursor: pointer;
	display: flex;
	align-items: center;
	justify-content: center;
	transition: background 0.2s ease, color 0.2s ease, transform 0.2s ease;
}

.btn-excluir:hover {
	background: rgba(255, 255, 255, 0.2);
	color: white;
	transform: scale(1.05);
}

.summary-recetas-col {
	display: grid;
	gap: 6px;
}

.summary-none {
	color: var(--text-light);
	font-style: italic;
	font-size: 14px;
}

.recetas-tabla {
	width: 100%;
	border-collapse: collapse;
	font-size: 14px;
}

.recetas-tabla thead th {
	text-align: left;
	color: var(--text-light);
	font-size: 11px;
	text-transform: uppercase;
	letter-spacing: 0.05em;
	font-weight: 700;
	padding: 4px 8px 8px;
	border-bottom: 1px solid var(--border);
}

.recetas-tabla thead th.text-right {
	text-align: right;
}

.recetas-tabla tbody tr+tr td {
	border-top: 1px solid var(--border-light);
}

.recetas-tabla td {
	padding: 8px;
	vertical-align: middle;
}

.receta-nombre-cell {
	font-weight: 700;
	color: var(--text-h);
}

.receta-cat-cell {
	color: var(--text-light);
	font-size: 13px;
}

.cantidad-cell {
	width: 90px;
	font-weight: 700;
	color: var(--text-h);
}

.summary-pedidos-col {
	margin-top: 18px;
	padding-top: 14px;
	border-top: 1px dashed var(--border-light);
	display: flex;
	flex-direction: column;
	gap: 8px;
}

.pedidos-tabla-wrapper {
	max-height: 160px;
	overflow-y: auto;
	border: 1px solid var(--border-light);
	border-radius: 10px;
	background: var(--bg);
}

.pedidos-tabla {
	width: 100%;
	border-collapse: collapse;
	font-size: 13px;
}

.pedidos-tabla thead th {
	text-align: left;
	color: var(--text-light);
	font-size: 10px;
	text-transform: uppercase;
	letter-spacing: 0.05em;
	font-weight: 700;
	padding: 4px 8px 8px;
	border-bottom: 1px dashed var(--border);
}

.pedidos-tabla thead th.text-right {
	text-align: right;
}

.pedidos-tabla tbody tr+tr td {
	border-top: 1px solid var(--border-light);
}

.pedidos-tabla td {
	padding: 8px;
	vertical-align: middle;
	color: var(--text-h);
}

.pedido-id-cell {
	font-weight: 700;
	color: var(--primary);
	font-family: monospace;
}

.pedido-cliente-cell {
	font-weight: 600;
}

.pedido-categoria-cell {
	color: var(--text-light);
	font-size: 12px;
	font-weight: 600;
}

.pedido-stems-cell {
	font-weight: 700;
}

@media (max-width: 768px) {
	.operadores-header {
		flex-direction: column;
		align-items: flex-start;
	}
}
</style>
