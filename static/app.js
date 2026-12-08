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
// recipeId -> Set of ingredient IDs the user wants to add despite "check pantry"
const recipePantryInclusions = new Map();
let recipesData = [];
let categoriesData = [];
let shopItemsData = [];

try {
  const recipesScript = $('#recipes-data');
  if (recipesScript) recipesData = JSON.parse(recipesScript.textContent);
} catch (e) { console.error('Failed to parse recipes data', e); }

try {
  const categoriesScript = $('#categories-data');
  if (categoriesScript) categoriesData = JSON.parse(categoriesScript.textContent);
  shopItemsData = categoriesData.flatMap(c => c.items || []);
} catch (e) { console.error('Failed to parse categories data', e); }

function buildItemOptions(selectedId) {
  return shopItemsData.map(i => {
    const selected = i.id === selectedId ? ' selected' : '';
    const unit = i.unit ? ` (${i.unit})` : '';
    return `<option value="${i.id}" data-name="${i.name}" data-unit="${i.unit || ''}"${selected}>${i.name}${unit}</option>`;
  }).join('');
}

function getShopItem(id) {
  return shopItemsData.find(i => i.id === id);
}

function getRecipe(id) {
  return recipesData.find(r => r.id === id);
}

function formatQty(qty, unit) {
  if (!qty && qty !== 0) return unit || '';
  const q = qty === Math.round(qty) ? Math.round(qty) : parseFloat(qty.toFixed(2));
  return unit ? `${q} ${unit}` : `${q}`;
}

// Compute per-recipe contributions to shop items (always-add + accepted check-pantry).
function getRecipeItemContributions(recipeId) {
  const recipe = getRecipe(recipeId);
  const count = recipeCounts.get(recipeId) || 0;
  const inclusions = recipePantryInclusions.get(recipeId) || new Set();
  const contributions = new Map();
  if (!recipe || count <= 0) return contributions;

  for (const ing of recipe.ingredients) {
    if (ing.restock === 'check' && !inclusions.has(ing.id)) continue;
    const shopItemId = ing.shop_item_id;
    if (!shopItemId) continue;
    const qty = (ing.quantity || 0) * count;
    contributions.set(shopItemId, (contributions.get(shopItemId) || 0) + qty);
  }
  return contributions;
}

// Total recipe-derived quantity for a shop item across all selected meals.
function getRecipeContributionForItem(shopItemId) {
  let total = 0;
  recipeCounts.forEach((count, recipeId) => {
    if (count <= 0) return;
    const contributions = getRecipeItemContributions(recipeId);
    total += contributions.get(shopItemId) || 0;
  });
  return total;
}

// Effective display count shown on a shop-item counter.
function getItemDisplayCount(shopItemId) {
  const manual = itemCounts.get(shopItemId) || 0;
  const recipeQty = getRecipeContributionForItem(shopItemId);
  const shopItem = getShopItem(shopItemId);
  const baseQty = shopItem?.quantity || 1;
  const recipeCount = recipeQty / baseQty;
  return manual + recipeCount;
}

function updateItemCounterDisplays() {
  $$('.item-card').forEach(card => {
    const id = parseInt(card.dataset.id, 10);
    const counter = $('.counter', card);
    if (!counter) return;
    const total = getItemDisplayCount(id);
    $('.count', counter).textContent = total === Math.round(total) ? Math.round(total) : total.toFixed(1);
    card.classList.toggle('selected', total > 0 || (itemCounts.get(id) || 0) > 0);
  });
}

function getSelection() {
  const recipes = {};
  recipeCounts.forEach((count, id) => { if (count > 0) recipes[id] = count; });
  const items = {};
  itemCounts.forEach((count, id) => { if (count > 0) items[id] = count; });
  const inclusions = {};
  recipePantryInclusions.forEach((set, recipeId) => {
    if ((recipeCounts.get(recipeId) || 0) > 0) {
      inclusions[recipeId] = Array.from(set);
    }
  });
  return { recipes, items, inclusions };
}

function hasSelection() {
  return recipeCounts.size > 0 || itemCounts.size > 0;
}

function setCount(map, id, delta, cardSelector, displayValueFn) {
  const current = map.get(id) || 0;
  const next = Math.max(0, current + delta);
  if (next === 0) map.delete(id);
  else map.set(id, next);

  const card = $(`${cardSelector}[data-id="${id}"]`);
  if (card) {
    card.classList.toggle('selected', next > 0);
    const counter = $('.counter', card);
    if (counter) {
      const displayValue = displayValueFn ? displayValueFn(next) : next;
      $('.count', counter).textContent = displayValue === Math.round(displayValue) ? Math.round(displayValue) : displayValue.toFixed(1);
    }
  }

  updatePreview();
}

async function setRecipeCount(id, delta) {
  const current = recipeCounts.get(id) || 0;
  if (delta > 0 && current === 0) {
    const recipe = getRecipe(id);
    const checkIngredients = recipe?.ingredients?.filter(ing => ing.restock === 'check') || [];
    if (checkIngredients.length > 0) {
      const accepted = await showPantryModal(recipe, checkIngredients);
      if (!accepted) return;
      recipePantryInclusions.set(id, new Set(accepted));
    }
  }

  setCount(recipeCounts, id, delta, '.recipe-card', c => c);

  if (delta < 0 && (recipeCounts.get(id) || 0) === 0) {
    recipePantryInclusions.delete(id);
  }
}

function setItemCount(id, delta) {
  setCount(itemCounts, id, delta, '.item-card', () => getItemDisplayCount(id));
}

function showPantryModal(recipe, checkIngredients) {
  return new Promise((resolve) => {
    const modal = $('#pantry-modal');
    const form = $('#pantry-form');
    const options = $('#pantry-options');
    const recipeName = $('#pantry-recipe-name');
    if (!modal || !form || !options) return resolve(null);

    recipeName.textContent = recipe.name;
    options.innerHTML = checkIngredients.map(ing => {
      const shopItem = getShopItem(ing.shop_item_id);
      const name = shopItem ? shopItem.name : ing.name;
      const qty = formatQty(ing.quantity, ing.unit);
      return `
        <label class="pantry-option">
          <input type="checkbox" name="pantry" value="${ing.id}" checked>
          <span>${name}${qty ? ` — ${qty}` : ''}</span>
        </label>
      `;
    }).join('');

    modal.style.display = 'flex';

    const cleanup = () => {
      modal.style.display = 'none';
      form.reset();
    };

    form.onsubmit = (e) => {
      e.preventDefault();
      const checked = $$('input[name="pantry"]:checked', form).map(cb => parseInt(cb.value, 10));
      cleanup();
      resolve(checked);
    };

    const cancelBtn = $('#pantry-cancel');
    if (cancelBtn) {
      cancelBtn.onclick = () => {
        cleanup();
        resolve(null);
      };
    }

    modal.onclick = (e) => {
      if (e.target === modal) {
        cleanup();
        resolve(null);
      }
    };
  });
}

function toggleEditForm(card, show) {
  const view = $('.recipe-card-view', card);
  const form = $('.recipe-edit-form', card);
  if (!view || !form) return;
  view.style.display = show ? 'none' : 'block';
  form.style.display = show ? 'block' : 'none';
}

function buildPreviewItems() {
  const items = new Map();

  // Manual shop item selections
  itemCounts.forEach((count, shopItemId) => {
    const shopItem = getShopItem(shopItemId);
    if (!shopItem) return;
    const category = categoriesData.find(c => c.id === shopItem.category_id);
    const qty = (shopItem.quantity || 1) * count;
    items.set(`shop-${shopItemId}`, {
      name: shopItem.name,
      quantity: qty,
      unit: shopItem.unit,
      category: category?.name || 'Other',
      optional: false,
      notes: '',
    });
  });

  // Recipe-derived ingredients
  recipeCounts.forEach((count, recipeId) => {
    const recipe = getRecipe(recipeId);
    if (!recipe || count <= 0) return;
    const inclusions = recipePantryInclusions.get(recipeId) || new Set();
    for (const ing of recipe.ingredients) {
      if (ing.restock === 'check' && !inclusions.has(ing.id)) continue;
      const shopItem = getShopItem(ing.shop_item_id);
      const name = shopItem ? shopItem.name : ing.name;
      const unit = shopItem ? shopItem.unit : ing.unit;
      const category = shopItem ? categoriesData.find(c => c.id === shopItem.category_id)?.name : 'Other';
      const qty = (ing.quantity || 0) * count;
      if (qty <= 0) continue;
      const key = shopItem ? `shop-${shopItem.id}` : `recipe-${recipeId}-${ing.id}`;
      const existing = items.get(key);
      if (existing) {
        existing.quantity += qty;
        existing.optional = existing.optional && ing.optional;
        if (!existing.notes.includes(`from ${recipe.name}`)) {
          existing.notes = existing.notes ? `${existing.notes}, from ${recipe.name}` : `from ${recipe.name}`;
        }
      } else {
        items.set(key, {
          name,
          quantity: qty,
          unit,
          category,
          optional: ing.optional,
          notes: `from ${recipe.name}`,
        });
      }
    }
  });

  return Array.from(items.values());
}

function updatePreview() {
  const previewCard = $('#preview-card');
  if (!previewCard) return;

  updateItemCounterDisplays();

  if (!hasSelection()) {
    previewCard.style.display = 'none';
    return;
  }

  previewCard.style.display = 'block';

  // Meals: names only
  const selectedRecipes = $('#selected-recipes', previewCard);
  const selectedMeals = [];
  recipeCounts.forEach((count, id) => {
    const meal = recipesData.find(r => r.id === id);
    if (meal) {
      selectedMeals.push(`<div class="preview-recipe"><strong>${meal.name} x ${count}</strong></div>`);
    }
  });
  selectedRecipes.innerHTML = selectedMeals.length ? '<h3>Meals</h3>' + selectedMeals.join('') : '';

  // Items: merged manual + recipe ingredients grouped by category
  const selectedItems = $('#selected-items', previewCard);
  const byCategory = {};
  for (const item of buildPreviewItems()) {
    const catName = item.category || 'Other';
    if (!byCategory[catName]) byCategory[catName] = [];
    const qty = formatQty(item.quantity, item.unit);
    const optionalBadge = item.optional ? ' <span class="badge">optional</span>' : '';
    const notes = item.notes ? ` <span class="meta">(${item.notes})</span>` : '';
    byCategory[catName].push(`<span class="preview-item">${item.name}${qty ? ` - ${qty}` : ''}${optionalBadge}${notes}</span>`);
  }

  const itemGroups = Object.entries(byCategory)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([cat, items]) => `<div class="preview-group"><strong>${cat}</strong><p>${items.join(', ')}</p></div>`)
    .join('');
  selectedItems.innerHTML = itemGroups ? '<h3>Items</h3>' + itemGroups : '';

    $('#unselected-recipes', previewCard).innerHTML = '';
  $('#unselected-items', previewCard).innerHTML = '';
}

function initHomePage() {
  // Meal counters + inline editing
  $$('.recipe-card').forEach(card => {
    const id = parseInt(card.dataset.id, 10);
    const counter = $('.counter', card);
    if (!counter) return;

        $('.dec', counter).addEventListener('click', async e => { e.stopPropagation(); await setRecipeCount(id, -1); });
    $('.inc', counter).addEventListener('click', async e => { e.stopPropagation(); await setRecipeCount(id, 1); });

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
        <select class="ing-item" required>
          <option value="" disabled selected>Item</option>
          ${buildItemOptions()}
        </select>
        <input type="number" step="any" class="ing-qty" placeholder="Count">
        <select class="ing-restock">
          <option value="always" selected>Always add</option>
          <option value="check">Check pantry</option>
        </select>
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
        const item = $('.ing-item', row);
        const shopItemId = parseInt(item.value, 10) || null;
        if (!shopItemId) return;
        const option = item.selectedOptions[0];
        ingredients.push({
          shop_item_id: shopItemId,
          name: option?.dataset.name || item.options[item.selectedIndex]?.text?.split(' (')[0] || '',
          quantity: parseFloat($('.ing-qty', row).value) || null,
          unit: option?.dataset.unit || null,
          notes: $('.ing-notes', row).value.trim() || null,
          restock: $('.ing-restock', row).value || 'always',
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
    if ($$('#new-meal-ingredients .ingredient-row').length === 0) addNewMealIngredient();
  });

  $('#cancel-add-meal')?.addEventListener('click', () => {
    $('#add-meal-form').style.display = 'none';
    $('#add-meal-btn').style.display = 'inline-flex';
  });

  $('#add-meal-form')?.addEventListener('submit', async e => {
    e.preventDefault();
    const name = $('#new-meal-name').value.trim();
    const ingredients = [];
    $$('#new-meal-ingredients .ingredient-row').forEach(row => {
      const item = $('.ing-item', row);
      const shopItemId = parseInt(item.value, 10) || null;
      if (!shopItemId) return;
      const option = item.selectedOptions[0];
      ingredients.push({
        shop_item_id: shopItemId,
        name: option?.dataset.name || item.options[item.selectedIndex]?.text?.split(' (')[0] || '',
        quantity: parseFloat($('.ing-qty', row).value) || null,
        unit: option?.dataset.unit || null,
        notes: $('.ing-notes', row).value.trim() || null,
        restock: $('.ing-restock', row).value || 'always',
      });
    });

    await api('/api/recipes', {
      method: 'POST',
      body: JSON.stringify({ name, source: null, notes: null, ingredients }),
    });
    window.location.reload();
  });

  // Quick-add meal: ingredient rows
  function addNewMealIngredient() {
    const container = $('#new-meal-ingredients');
    if (!container) return;
    const row = document.createElement('div');
    row.className = 'ingredient-row';
    row.innerHTML = `
      <select class="ing-item" required>
        <option value="" disabled selected>Item</option>
        ${buildItemOptions()}
      </select>
      <input type="number" step="any" class="ing-qty" placeholder="Count">
      <select class="ing-restock">
        <option value="always" selected>Always add</option>
        <option value="check">Check pantry</option>
      </select>
      <input type="text" class="ing-notes" placeholder="Notes">
      <button type="button" class="danger remove-ingredient">×</button>
    `;
    container.appendChild(row);
  }

  $('#add-meal-form')?.addEventListener('click', e => {
    if (e.target.classList.contains('remove-ingredient')) {
      e.target.closest('.ingredient-row').remove();
    }
    if (e.target.classList.contains('add-new-ingredient')) {
      addNewMealIngredient();
    }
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
    const { recipes, items, inclusions } = getSelection();
    if (Object.keys(recipes).length === 0 && Object.keys(items).length === 0) {
      return alert('Select at least one meal or item.');
    }
    const name = prompt('Name this shopping list:') || 'Shopping List';
    const list = await api('/api/shopping-lists', {
      method: 'POST',
      body: JSON.stringify({ name, recipe_counts: recipes, item_counts: items, recipe_ingredient_inclusions: inclusions }),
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

  $$('.list-item .delete-item').forEach(btn => {
    btn.addEventListener('click', async () => {
      const itemId = parseInt(btn.dataset.id, 10);
      if (!confirm('Delete this item?')) return;
      await api(`/api/shopping-lists/${listId}/items/${itemId}`, { method: 'DELETE' });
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

  function addRecipeIngredient(selectedId) {
    const tpl = document.createElement('div');
    tpl.className = 'ingredient-row';
    tpl.innerHTML = `
      <select class="ing-item" required>
        <option value="" disabled ${selectedId ? '' : 'selected'}>Item</option>
        ${buildItemOptions(selectedId)}
      </select>
      <input type="number" step="any" class="ing-qty" placeholder="Count">
      <select class="ing-restock">
        <option value="always" selected>Always add</option>
        <option value="check">Check pantry</option>
      </select>
      <input type="text" class="ing-notes" placeholder="Notes">
      <button type="button" class="danger remove-ingredient">×</button>
    `;
    $('#ingredients').appendChild(tpl);
  }

  $('#add-ingredient')?.addEventListener('click', () => addRecipeIngredient());

  $('#ingredients')?.addEventListener('click', e => {
    if (e.target.classList.contains('remove-ingredient')) {
      e.target.closest('.ingredient-row').remove();
    }
  });

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const formData = new FormData(form);
    const ingredients = [];
    $$('.ingredient-row', form).forEach(row => {
      const item = $('.ing-item', row);
      const shopItemId = parseInt(item.value, 10) || null;
      if (!shopItemId) return;
      const option = item.selectedOptions[0];
      ingredients.push({
        shop_item_id: shopItemId,
        name: option?.dataset.name || item.options[item.selectedIndex]?.text?.split(' (')[0] || '',
        quantity: parseFloat($('.ing-qty', row).value) || null,
        unit: option?.dataset.unit || null,
        notes: $('.ing-notes', row).value.trim() || null,
        restock: $('.ing-restock', row).value || 'always',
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