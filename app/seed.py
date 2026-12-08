import json
import os
from sqlalchemy.orm import Session
from app import crud, schemas, models


def load_seed_data(db: Session, seed_dir: str = "recipes") -> int:
    if not os.path.isdir(seed_dir):
        return 0

    existing = db.query(models.Recipe.name).count()
    if existing > 0:
        return 0

    count = 0
    for filename in sorted(os.listdir(seed_dir)):
        if not filename.endswith(".json"):
            continue
        path = os.path.join(seed_dir, filename)
        with open(path, "r", encoding="utf-8") as f:
            data = json.load(f)

        recipes = data.get("recipes", [])
        for recipe_data in recipes:
            ingredients = [schemas.IngredientCreate(**ing) for ing in recipe_data.get("ingredients", [])]
            recipe = schemas.RecipeCreate(
                name=recipe_data["name"],
                source=recipe_data.get("source"),
                notes=recipe_data.get("notes"),
                ingredients=ingredients,
            )
            crud.create_recipe(db, recipe)
            count += 1

    return count


def load_shop_seed_data(db: Session, seed_path: str = "shop_items.json") -> int:
    if not os.path.isfile(seed_path):
        return 0

    existing = db.query(models.Category).count()
    if existing > 0:
        return 0

    with open(seed_path, "r", encoding="utf-8") as f:
        data = json.load(f)

    categories = data.get("categories", [])
    category_map = {}
    for i, cat_name in enumerate(categories):
        db_cat = models.Category(name=cat_name, sort_order=i)
        db.add(db_cat)
        db.flush()
        category_map[cat_name] = db_cat.id

    count = 0
    for item_data in data.get("items", []):
        db_item = models.ShopItem(
            category_id=category_map[item_data["category"]],
            name=item_data["name"],
            quantity=item_data.get("quantity"),
            unit=item_data.get("unit"),
            sort_order=count,
        )
        db.add(db_item)
        count += 1

    db.commit()
    return count
