from typing import Optional, List, Dict
from sqlalchemy.orm import Session, joinedload
from app import models, schemas


# Category / Shop Item CRUD

def create_category(db: Session, category: schemas.CategoryCreate) -> models.Category:
    db_category = models.Category(name=category.name, sort_order=category.sort_order)
    db.add(db_category)
    db.commit()
    db.refresh(db_category)
    return db_category


def get_category(db: Session, category_id: int) -> Optional[models.Category]:
    return db.query(models.Category).filter(models.Category.id == category_id).first()


def list_categories(db: Session) -> List[models.Category]:
    return (
        db.query(models.Category)
        .order_by(models.Category.sort_order, models.Category.name)
        .options(joinedload(models.Category.items))
        .all()
    )


def update_category(db: Session, category_id: int, update: schemas.CategoryUpdate) -> Optional[models.Category]:
    db_category = get_category(db, category_id)
    if not db_category:
        return None
    if update.name is not None:
        db_category.name = update.name
    if update.sort_order is not None:
        db_category.sort_order = update.sort_order
    db.commit()
    db.refresh(db_category)
    return db_category


def delete_category(db: Session, category_id: int) -> bool:
    db_category = get_category(db, category_id)
    if not db_category:
        return False
    db.delete(db_category)
    db.commit()
    return True


def create_shop_item(db: Session, item: schemas.ShopItemCreate) -> models.ShopItem:
    db_item = models.ShopItem(
        category_id=item.category_id,
        name=item.name,
        quantity=item.quantity,
        unit=item.unit,
        sort_order=item.sort_order,
    )
    db.add(db_item)
    db.commit()
    db.refresh(db_item)
    return db_item


def get_shop_item(db: Session, item_id: int) -> Optional[models.ShopItem]:
    return db.query(models.ShopItem).filter(models.ShopItem.id == item_id).first()


def list_shop_items(db: Session) -> List[models.ShopItem]:
    return db.query(models.ShopItem).order_by(models.ShopItem.sort_order, models.ShopItem.name).all()


def update_shop_item(db: Session, item_id: int, update: schemas.ShopItemUpdate) -> Optional[models.ShopItem]:
    db_item = get_shop_item(db, item_id)
    if not db_item:
        return None
    for field, value in update.model_dump(exclude_unset=True).items():
        setattr(db_item, field, value)
    db.commit()
    db.refresh(db_item)
    return db_item


def delete_shop_item(db: Session, item_id: int) -> bool:
    db_item = get_shop_item(db, item_id)
    if not db_item:
        return False
    db.delete(db_item)
    db.commit()
    return True


# Recipe CRUD

def create_recipe(db: Session, recipe: schemas.RecipeCreate) -> models.Recipe:
    db_recipe = models.Recipe(
        name=recipe.name,
        source=recipe.source,
        notes=recipe.notes,
    )
    db.add(db_recipe)
    db.flush()

    for ing in recipe.ingredients:
        db_ingredient = models.Ingredient(
            recipe_id=db_recipe.id,
            shop_item_id=ing.shop_item_id,
            name=ing.name,
            quantity=ing.quantity,
            unit=ing.unit,
            notes=ing.notes,
            optional=ing.optional,
            restock=ing.restock or "always",
        )
        db.add(db_ingredient)

    db.commit()
    db.refresh(db_recipe)
    return db_recipe


def get_recipe(db: Session, recipe_id: int) -> Optional[models.Recipe]:
    return db.query(models.Recipe).filter(models.Recipe.id == recipe_id).first()


def list_recipes(db: Session) -> List[models.Recipe]:
    return db.query(models.Recipe).order_by(models.Recipe.name).all()


def update_recipe(db: Session, recipe_id: int, recipe: schemas.RecipeUpdate) -> Optional[models.Recipe]:
    db_recipe = get_recipe(db, recipe_id)
    if not db_recipe:
        return None

    db_recipe.name = recipe.name
    db_recipe.source = recipe.source
    db_recipe.notes = recipe.notes

    if recipe.ingredients is not None:
        db.query(models.Ingredient).filter(models.Ingredient.recipe_id == recipe_id).delete()
        for ing in recipe.ingredients:
            db_ingredient = models.Ingredient(
                recipe_id=recipe_id,
                shop_item_id=ing.shop_item_id,
                name=ing.name,
                quantity=ing.quantity,
                unit=ing.unit,
                notes=ing.notes,
                optional=ing.optional,
                restock=ing.restock or "always",
            )
            db.add(db_ingredient)

    db.commit()
    db.refresh(db_recipe)
    return db_recipe


def delete_recipe(db: Session, recipe_id: int) -> bool:
    db_recipe = get_recipe(db, recipe_id)
    if not db_recipe:
        return False
    db.delete(db_recipe)
    db.commit()
    return True


# Shopping List CRUD

def _aggregate_recipe_ingredients(recipe_counts: Dict[int, int], db: Session, inclusions: Dict[int, List[int]] = None):
    recipe_ingredients = {}
    inclusions = inclusions or {}

    for recipe_id, count in recipe_counts.items():
        if count <= 0:
            continue
        recipe = get_recipe(db, recipe_id)
        if not recipe:
            continue
        included_ids = set(inclusions.get(recipe_id, []))
        for ingredient in recipe.ingredients:
            if ingredient.restock == "check" and ingredient.id not in included_ids:
                continue

            shop_item = None
            if ingredient.shop_item_id:
                shop_item = get_shop_item(db, ingredient.shop_item_id)

            if shop_item:
                key = (shop_item.name.strip().lower(), (shop_item.unit or "").strip().lower(), shop_item.id)
                values = {
                    "name": shop_item.name,
                    "unit": shop_item.unit,
                    "quantity": (ingredient.quantity or 0.0) * count,
                    "notes": set(),
                    "optional": ingredient.optional,
                    "ingredient_id": ingredient.id,
                    "recipe_id": recipe_id,
                    "shop_item_id": shop_item.id,
                }
            else:
                key = (ingredient.name.strip().lower(), (ingredient.unit or "").strip().lower(), None)
                values = {
                    "name": ingredient.name,
                    "unit": ingredient.unit,
                    "quantity": (ingredient.quantity or 0.0) * count,
                    "notes": set(),
                    "optional": ingredient.optional,
                    "ingredient_id": ingredient.id,
                    "recipe_id": recipe_id,
                    "shop_item_id": None,
                }

            if ingredient.notes:
                values["notes"].add(ingredient.notes)

            if key in recipe_ingredients:
                existing = recipe_ingredients[key]
                existing["quantity"] += values["quantity"]
                existing["notes"].update(values["notes"])
                existing["optional"] = existing["optional"] and values["optional"]
            else:
                recipe_ingredients[key] = values

    return recipe_ingredients


def _aggregate_shop_items(item_counts: Dict[int, int], db: Session):
    items = {}

    for item_id, count in item_counts.items():
        if count <= 0:
            continue
        item = get_shop_item(db, item_id)
        if not item:
            continue
        key = (item.name.strip().lower(), (item.unit or "").strip().lower(), item.id)
        items[key] = {
            "name": item.name,
            "unit": item.unit,
            "quantity": (item.quantity if item.quantity is not None else 1.0) * count,
            "notes": set(),
            "optional": False,
            "ingredient_id": None,
            "recipe_id": None,
            "shop_item_id": item.id,
        }

    return items


def _build_items(recipe_counts: Dict[int, int], item_counts: Dict[int, int], db: Session, inclusions: Dict[int, List[int]] = None):
    combined = {}

    def merge(key, values):
        if key in combined:
            existing = combined[key]
            existing["quantity"] += values["quantity"]
            existing["notes"].update(values["notes"])
            existing["optional"] = existing["optional"] and values["optional"]
        else:
            combined[key] = values

    for key, values in _aggregate_recipe_ingredients(recipe_counts, db, inclusions).items():
        merge(key, values)

    for key, values in _aggregate_shop_items(item_counts, db).items():
        merge(key, values)

    return combined


def preview_shopping_list(db: Session, data: schemas.ShoppingListCreate) -> models.ShoppingList:
    name = data.name or "Shopping List"
    db_list = models.ShoppingList(name=name)
    aggregated = _build_items(data.recipe_counts, data.item_counts, db, data.recipe_ingredient_inclusions)

    for values in aggregated.values():
        db_item = models.ShoppingListItem(
            shopping_list_id=None,
            ingredient_id=values["ingredient_id"],
            recipe_id=values["recipe_id"],
            shop_item_id=values["shop_item_id"],
            name=values["name"],
            quantity=round(values["quantity"], 3) if values["quantity"] else None,
            unit=values["unit"],
            notes=", ".join(values["notes"]) if values["notes"] else None,
            optional=values["optional"],
        )
        db_list.items.append(db_item)

    return db_list


def create_shopping_list(db: Session, data: schemas.ShoppingListCreate) -> models.ShoppingList:
    name = data.name or "Shopping List"
    db_list = models.ShoppingList(name=name)
    db.add(db_list)
    db.flush()

    aggregated = _build_items(data.recipe_counts, data.item_counts, db, data.recipe_ingredient_inclusions)

    for values in aggregated.values():
        db_item = models.ShoppingListItem(
            shopping_list_id=db_list.id,
            ingredient_id=values["ingredient_id"],
            recipe_id=values["recipe_id"],
            shop_item_id=values["shop_item_id"],
            name=values["name"],
            quantity=round(values["quantity"], 3) if values["quantity"] else None,
            unit=values["unit"],
            notes=", ".join(values["notes"]) if values["notes"] else None,
            optional=values["optional"],
        )
        db.add(db_item)

    db.commit()
    db.refresh(db_list)
    return db_list


def get_shopping_list(db: Session, list_id: int) -> Optional[models.ShoppingList]:
    return db.query(models.ShoppingList).filter(models.ShoppingList.id == list_id).first()


def list_shopping_lists(db: Session) -> List[models.ShoppingList]:
    return db.query(models.ShoppingList).order_by(models.ShoppingList.created_at.desc()).all()


def update_shopping_list(db: Session, list_id: int, update: schemas.ShoppingListUpdate) -> Optional[models.ShoppingList]:
    db_list = get_shopping_list(db, list_id)
    if not db_list:
        return None
    if update.name is not None:
        db_list.name = update.name
    db.commit()
    db.refresh(db_list)
    return db_list


def delete_shopping_list(db: Session, list_id: int) -> bool:
    db_list = get_shopping_list(db, list_id)
    if not db_list:
        return False
    db.delete(db_list)
    db.commit()
    return True


def add_item_to_list(db: Session, list_id: int, item: schemas.ShoppingListItemCreate) -> models.ShoppingListItem:
    db_item = models.ShoppingListItem(
        shopping_list_id=list_id,
        ingredient_id=item.ingredient_id,
        recipe_id=item.recipe_id,
        shop_item_id=item.shop_item_id,
        name=item.name,
        quantity=item.quantity,
        unit=item.unit,
        notes=item.notes,
        optional=item.optional,
        is_manual=item.is_manual,
    )
    db.add(db_item)
    db.commit()
    db.refresh(db_item)
    return db_item


def get_list_item(db: Session, item_id: int) -> Optional[models.ShoppingListItem]:
    return db.query(models.ShoppingListItem).filter(models.ShoppingListItem.id == item_id).first()


def update_list_item(db: Session, item_id: int, update: schemas.ShoppingListItemUpdate) -> Optional[models.ShoppingListItem]:
    db_item = get_list_item(db, item_id)
    if not db_item:
        return None
    for field, value in update.model_dump(exclude_unset=True).items():
        setattr(db_item, field, value)
    db.commit()
    db.refresh(db_item)
    return db_item


def delete_list_item(db: Session, item_id: int) -> bool:
    db_item = get_list_item(db, item_id)
    if not db_item:
        return False
    db.delete(db_item)
    db.commit()
    return True


# Seeding

def seed_recipes(db: Session, recipes: List[schemas.RecipeCreate]) -> int:
    count = 0
    for recipe in recipes:
        create_recipe(db, recipe)
        count += 1
    return count


def seed_shop_items(db: Session, categories: List[schemas.CategoryCreate], items: List[schemas.ShopItemCreate]) -> int:
    existing_cats = db.query(models.Category).count()
    if existing_cats > 0:
        return 0

    category_map = {}
    sort = 0
    for cat in categories:
        db_cat = models.Category(name=cat.name, sort_order=sort)
        db.add(db_cat)
        db.flush()
        category_map[cat.name] = db_cat.id
        sort += 1

    count = 0
    for item in items:
        db_item = models.ShopItem(
            category_id=category_map[item.category_id],
            name=item.name,
            quantity=item.quantity,
            unit=item.unit,
            sort_order=item.sort_order,
        )
        db.add(db_item)
        count += 1

    db.commit()
    return count
