// Run the repository's existing v1 schema against stdin. Never log submitted values.
const Ajv = require('ajv/dist/2020');
const schema = require('../../../projects/dashboard-sdk/src/lib/dashboard-config/dashboard-config.schema.json');
const validate = new Ajv({strict: false}).compile(schema);
const config = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));
if (!validate(config)) process.exit(1);
if (config.filters?.some(f => f.optionSource && f.options.length)) process.exit(1);
const filters = new Map((config.filters || []).map(f => [f.key, f.type]));
if (filters.size !== (config.filters || []).length ||
    new Set(config.widgets.map(w => w.id)).size !== config.widgets.length) process.exit(1);
for (const widget of config.widgets) {
  if (widget.selection && !filters.has(widget.selection.filterKey)) process.exit(1);
  for (const mapping of widget.filterMappings || []) {
    if (!filters.has(mapping.filterKey) ||
        (filters.get(mapping.filterKey) === 'date-range') !== !!mapping.filterField ||
        (mapping.target === 'query' && mapping.op !== 'eq')) process.exit(1);
  }
}
