const text = (value, max = 500) => String(value ?? '').trim().slice(0, max);

export const INTERACTIVE_OPERATIONS = new Set([
  'set_text', 'add_model', 'remove_model', 'add_color', 'remove_color', 'toggle_component',
]);

export function applyInteractiveOperations(input, operations = []) {
  const config = JSON.parse(JSON.stringify(input || {}));
  if (!Array.isArray(config.groups)) config.groups = [];
  const applied = [];
  for (const operation of operations.slice(0, 30)) {
    if (!INTERACTIVE_OPERATIONS.has(operation?.type)) continue;
    const group = config.groups.find(item => String(item.id) === String(operation.groupId));
    if (['add_model', 'remove_model', 'add_color', 'remove_color', 'toggle_component'].includes(operation.type) && !group) continue;
    if (operation.type === 'set_text') {
      const path = ['title', 'description', 'action.label', 'action.message'].includes(operation.path) ? operation.path : null;
      if (!path) continue;
      if (path.startsWith('action.')) config.action = { ...(config.action || {}), [path.slice(7)]: text(operation.value, 500) };
      else config[path] = text(operation.value, path === 'title' ? 180 : 500);
      applied.push({ ...operation, value: text(operation.value, 500) });
    } else if (operation.type === 'add_model') {
      const value = text(operation.value, 100);
      if (value && !group.models.includes(value)) group.models = [...(group.models || []), value].slice(0, 100);
      if (value) applied.push({ ...operation, value });
    } else if (operation.type === 'remove_model') {
      group.models = (group.models || []).filter(value => value !== text(operation.value, 100));
      applied.push(operation);
    } else if (operation.type === 'add_color') {
      const value = text(operation.value?.name || operation.value, 80);
      const hex = /^#[0-9a-f]{6}$/i.test(operation.value?.hex) ? operation.value.hex : null;
      if (value && !(group.colors || []).some(color => color.name === value)) group.colors = [...(group.colors || []), { id: `${group.id}-ai-${Date.now()}-${group.colors?.length || 0}`, name: value, hex, image: text(operation.value?.image, 500) || null, active: true }].slice(0, 100);
      if (value) applied.push({ ...operation, value: { name: value, hex } });
    } else if (operation.type === 'remove_color') {
      const value = text(operation.value, 80);
      group.colors = (group.colors || []).filter(color => color.name !== value && color.id !== value);
      applied.push(operation);
    } else if (operation.type === 'toggle_component') {
      const type = text(operation.componentType, 80);
      const existing = (group.components || []).find(component => component.type === type);
      const enabled = operation.enabled !== false;
      group.components = enabled && !existing ? [...(group.components || []), { id: `${group.id}-${type}`, type, label: type, visible: true, required: false }] : enabled ? group.components : (group.components || []).filter(component => component.type !== type);
      applied.push({ ...operation, enabled });
    }
  }
  return { config, applied };
}
