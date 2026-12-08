function $(sel, ctx = document) { return ctx.querySelector(sel); }
function $$(sel, ctx = document) { return Array.from(ctx.querySelectorAll(sel)); }

async function api(url, options = {}) {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(err || res.statusText);
  }
  return res.status === 204 ? null : res.json();
}

// Track recipe and shop-item counts.
const recipeCounts = new Map();
const itemCounts = new Map();
let recipesData = [];
let categoriesData = [];

try {
  const recipesScript = $('#recipes-data');
  if (recipesScript) recipesData = JSON.parse(recipesScript.textContent);
} catch (e) { console.error('Failed to parse recipes data', e); }

try {
  const categoriesScript = $('#categories-data');
  if (categoriesScript) categoriesData = JSON.parse(categoriesScript.textContent);
} catch (e) { console.error('Failed to parse categories data', e); }

function getSelection() {
  const recipes = {};
  recipeCounts.forEach((count, id) => { if (count > 0) recipes[id] = count; });
  const items = {};
  itemCounts.forEach((count, id) => { if (count > 0) items[id] = count; });
  return { recipes, items };
}

function hasSelection() {
  return recipeCounts.size > 0 || itemCounts.size > 0;
}

function setCount(map, id, delta, cardSelector) {
  const current = map.get(id) || 0;
  const next = Math.max(0, current + delta);
  if (next === 0) map.delete(id);
  else map.set(id, next);

  const card = $(`${cardSelector}[data-id="${id}"]`);
  if (card) {
    card.classList.toggle('selected', next > 0);
    const counter = $('.counter', card);
    if (counter) $('.count', counter).textContent = next;
  }

  updatePreview();
}

function setRecipeCount(id, delta) {
  setCount(recipeCounts, id, delta, '.recipe-card');
}

function setItemCount(id, delta) {
  setCount(itemCounts, id, delta, '.item-card');
}

function toggleEditForm(card, show) {
  const view = $('.recipe-card-view', card);
  const form = $('.recipe-edit-form', card);
  if (!view || !form) return;
  view.style.display = show ? 'none' : 'block';
  form.style.display = show ? 'block' : 'none';
}

function updatePreview() {
  const previewCard = $('#preview-card');
  if (!previewCard) return;

  if (!hasSelection()) {
    previewCard.style.display = 'none';
    return;
  }

  previewCard.style.display = 'block';

  // Selected meals
  const selectedRecipes = $('#selected-recipes', previewCard);
  const selectedMeals = [];
  recipeCounts.forEach((count, id) => {
    const meal = recipesData.find(r => r.id === id);
    if (meal) {
      const lines = meal.ingredients.map(ing => {
        const qty = ing.quantity ? `${ing.quantity * count} ` : '';
        const unit = ing.unit ? `${ing.unit} ` : '';
        return `  • ${qty}${unit}${ing.name}`;
      }).join('\n');
      selectedMeals.push(`<div class="preview-recipe"><strong>${meal.name} × ${count}</strong><pre class="preview-ingredients">${lines || '  (no ingredients)'}</pre></div>`);
    }
  });
  selectedRecipes.innerHTML = selectedMeals.length ? '<h3>Meals</h3>' + selectedMeals.join('') : '';

  // Selected shop items grouped by category
  const selectedItems = $('#selected-items', previewCard);
  const byCategory = {};
  itemCounts.forEach((count, id) => {
    const item = categoriesData.flatMap(c => c.items).find(i => i.id === id);
    if (!item) return;
    const cat = categoriesData.find(c => c.id === item.category_id);
    const catName = cat ? cat.name : 'Other';
    if (!byCategory[catName]) byCategory[catName] = [];
    byCategory[catName].push(`${item.name}${count > 1 ? ` × ${count}` : ''}`);
  });

  const itemGroups = Object.entries(byCategory)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([cat, names]) => `<div class="preview-group"><strong>${cat}</strong><p>${names.join(', ')}</p></div>`)
    .join('');
  selectedItems.innerHTML = itemGroups ? '<h3>Items</h3>' + itemGroups : '';

  // Hide unselected lists entirely to keep the preview focused.
  $('#unselected-recipes', previewCard).innerHTML = '';
  $('#unselected-items', previewCard).innerHTML = '';
}

function initHomePage() {
  // Meal counters + inline editing
  $$('.recipe-card').forEach(card => {
    const id = parseInt(card.dataset.id, 10);
    const counter = $('.counter', card);
    if (!counter) return;

    $('.dec', counter).addEventListener('click', e => { e.stopPropagation(); setRecipeCount(id, -1); });
    $('.inc', counter).addEventListener('click', e => { e.stopPropagation(); setRecipeCount(id, 1); });

    const view = $('.recipe-card-view', card);
    const form = $('.recipe-edit-form', card);
    if (!view || !form) return;

    view.addEventListener('click', () => {
      $$('.recipe-card').forEach(c => { if (c !== card) toggleEditForm(c, false); });
      toggleEditForm(card, true);
    });

    $('.cancel-edit', form).addEventListener('click', e => { e.stopPropagation(); toggleEditForm(card, false); });

    $('.add-ingredient', form).addEventListener('click', e => {
      e.stopPropagation();
      const row = document.createElement('div');
      row.className = 'ingredient-row';
      row.innerHTML = `
        <input type="text" class="ing-name" placeholder="Name" required>
        <input type="number" step="any" class="ing-qty" placeholder="Qty">
        <input type="text" class="ing-unit" placeholder="Unit">
        <input type="text" class="ing-notes" placeholder="Notes">
        <button type="button" class="danger remove-ingredient">×</button>
      `;
      $('.edit-ingredients', form).appendChild(row);
    });

    $('.edit-ingredients', form).addEventListener('click', e => {
      if (e.target.classList.contains('remove-ingredient')) {
        e.stopPropagation();
        e.target.closest('.ingredient-row').remove();
      }
    });

    form.addEventListener('submit', async e => {
      e.preventDefault();
      e.stopPropagation();

      const ingredients = [];
      $$('.ingredient-row', form).forEach(row => {
        const name = $('.ing-name', row).value.trim();
        if (!name) return;
        ingredients.push({
          name,
          quantity: parseFloat($('.ing-qty', row).value) || null,
          unit: $('.ing-unit', row).value.trim() || null,
          notes: $('.ing-notes', row).value.trim() || null,
        });
      });

      const recipe = {
        name: $('.edit-name', form).value.trim(),
        source: $('.edit-source', form).value.trim() || null,
        notes: $('.edit-notes', form).value.trim() || null,
        ingredients,
      };

      await api(`/api/recipes/${id}`, { method: 'PUT', body: JSON.stringify(recipe) });
      window.location.reload();
    });

    $('.delete-recipe', form).addEventListener('click', async e => {
      e.stopPropagation();
      if (!confirm('Delete this meal?')) return;
      await api(`/api/recipes/${id}`, { method: 'DELETE' });
      window.location.reload();
    });
  });

  // Shop item counters
  $$('.item-card').forEach(card => {
    const id = parseInt(card.dataset.id, 10);
    const counter = $('.counter', card);
    if (!counter) return;
    $('.dec', counter).addEventListener('click', e => { e.stopPropagation(); setItemCount(id, -1); });
    $('.inc', counter).addEventListener('click', e => { e.stopPropagation(); setItemCount(id, 1); });
  });

  // Add meal
  $('#add-meal-btn')?.addEventListener('click', () => {
    $('#add-meal-form').style.display = 'block';
    $('#add-meal-btn').style.display = 'none';
  });

  $('#cancel-add-meal')?.addEventListener('click', () => {
    $('#add-meal-form').style.display = 'none';
    $('#add-meal-btn').style.display = 'inline-flex';
  });

  $('#add-meal-form')?.addEventListener('submit', async e => {
    e.preventDefault();
    const name = $('#new-meal-name').value.trim();
    const raw = $('#new-meal-ingredients').value.trim();
    const ingredients = raw.split('\n').map(line => line.trim()).filter(Boolean).map(line => {
      const parts = line.split(',').map(p => p.trim());
      return {
        name: parts[0],
        quantity: parts[1] ? parseFloat(parts[1]) : null,
        unit: parts[2] || null,
      };
    });

    await api('/api/recipes', {
      method: 'POST',
      body: JSON.stringify({ name, source: null, notes: null, ingredients }),
    });
    window.location.reload();
  });

  // Add shop item
  $('#add-item-option-btn')?.addEventListener('click', () => {
    $('#add-item-option-form').style.display = 'block';
    $('#add-item-option-btn').style.display = 'none';
  });

  $('#cancel-add-item')?.addEventListener('click', () => {
    $('#add-item-option-form').style.display = 'none';
    $('#add-item-option-btn').style.display = 'inline-flex';
  });

  $('#add-item-option-form')?.addEventListener('submit', async e => {
    e.preventDefault();
    const name = $('#new-item-name').value.trim();
    const category_id = parseInt($('#new-item-category').value, 10);
    if (!name || !category_id) return;
    await api('/api/shop-items', {
      method: 'POST',
      body: JSON.stringify({ name, category_id }),
    });
    window.location.reload();
  });

  // Generate list
  $('#create-list-btn')?.addEventListener('click', async () => {
    const { recipes, items } = getSelection();
    if (Object.keys(recipes).length === 0 && Object.keys(items).length === 0) {
      return alert('Select at least one meal or item.');
    }
    const name = prompt('Name this shopping list:') || 'Shopping List';
    const list = await api('/api/shopping-lists', {
      method: 'POST',
      body: JSON.stringify({ name, recipe_counts: recipes, item_counts: items }),
    });
    window.location.href = `/shopping-lists/${list.id}`;
  });

  updatePreview();
}

function initListPage() {
  const listId = parseInt($('#list-id')?.value, 10);
  if (!listId) return;

  $$('.list-item input[type="checkbox"]').forEach(cb => {
    cb.addEventListener('change', async () => {
      const itemId = parseInt(cb.dataset.id, 10);
      await api(`/api/shopping-lists/${listId}/items/${itemId}`, {
        method: 'PUT',
        body: JSON.stringify({ acquired: cb.checked }),
      });
      window.location.reload();
    });
  });

  $('#add-item-form')?.addEventListener('submit', async e => {
    e.preventDefault();
    const name = $('#item-name').value.trim();
    const quantity = parseFloat($('#item-qty').value) || null;
    const unit = $('#item-unit').value.trim() || null;
    if (!name) return;
    await api(`/api/shopping-lists/${listId}/items`, {
      method: 'POST',
      body: JSON.stringify({ name, quantity, unit, is_manual: true }),
    });
    window.location.reload();
  });

  $('#delete-list-btn')?.addEventListener('click', async () => {
    if (!confirm('Delete this shopping list?')) return;
    await api(`/api/shopping-lists/${listId}`, { method: 'DELETE' });
    window.location.href = '/';
  });

  $('#export-btn')?.addEventListener('click', () => {
    window.open(`/api/shopping-lists/${listId}/export.md`);
  });
}

function initRecipeForm() {
  const form = $('#recipe-form');
  if (!form) return;

  let ingredientIndex = $$('.ingredient-row').length;

  $('#add-ingredient')?.addEventListener('click', () => {
    ingredientIndex += 1;
    const tpl = document.createElement('div');
    tpl.className = 'ingredient-row';
    tpl.innerHTML = `
      <input type="text" name="ingredients[${ingredientIndex}][name]" placeholder="Name" required>
      <input type="number" step="any" name="ingredients[${ingredientIndex}][quantity]" placeholder="Qty">
      <input type="text" name="ingredients[${ingredientIndex}][unit]" placeholder="Unit">
      <input type="text" name="ingredients[${ingredientIndex}][notes]" placeholder="Notes">
      <button type="button" class="danger remove-ingredient">×</button>
    `;
    $('#ingredients').appendChild(tpl);
  });

  $('#ingredients')?.addEventListener('click', e => {
    if (e.target.classList.contains('remove-ingredient')) {
      e.target.closest('.ingredient-row').remove();
    }
  });

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const formData = new FormData(form);
    const ingredients = [];
    const names = formData.getAll('ingredients[][name]');
    const quantities = formData.getAll('ingredients[][quantity]');
    const units = formData.getAll('ingredients[][unit]');
    const notes = formData.getAll('ingredients[][notes]');

    names.forEach((name, i) => {
      if (!name) return;
      ingredients.push({
        name,
        quantity: quantities[i] ? parseFloat(quantities[i]) : null,
        unit: units[i] || null,
        notes: notes[i] || null,
      });
    });

    const recipe = {
      name: formData.get('name'),
      source: formData.get('source') || null,
      notes: formData.get('notes') || null,
      ingredients,
    };

    const id = formData.get('id');
    const url = id ? `/api/recipes/${id}` : '/api/recipes';
    const method = id ? 'PUT' : 'POST';
    await api(url, { method, body: JSON.stringify(recipe) });
    window.location.href = '/recipes';
  });
}

document.addEventListener('DOMContentLoaded', () => {
  initHomePage();
  initListPage();
  initRecipeForm();
});