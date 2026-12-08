import os
from typing import List
from fastapi import FastAPI, Request, Depends, HTTPException
from fastapi.responses import HTMLResponse, PlainTextResponse, Response
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from sqlalchemy.orm import Session

from app.database import Base, engine, get_db, run_migrations
from app import models, crud, schemas, seed


Base.metadata.create_all(bind=engine)

app = FastAPI(title="Recipe Shopping List Generator")

app.mount("/static", StaticFiles(directory="static"), name="static")
templates = Jinja2Templates(directory="app/templates")


def nice_num(value):
    if value is None:
        return ""
    if value == int(value):
        return str(int(value))
    return f"{value:g}"


templates.env.filters["nice_num"] = nice_num


@app.on_event("startup")
def startup():
    run_migrations()
    db = next(get_db())
    try:
        seed.load_seed_data(db)
        seed.load_shop_seed_data(db)
    finally:
        db.close()


# Web UI routes

@app.get("/", response_class=HTMLResponse)
def home(request: Request, db: Session = Depends(get_db)):
    recipes = [schemas.RecipeOut.model_validate(r).model_dump() for r in crud.list_recipes(db)]
    categories = [
        {
            "id": c.id,
            "name": c.name,
            "sort_order": c.sort_order,
            "items": [
                {
                    "id": i.id,
                    "category_id": i.category_id,
                    "name": i.name,
                    "quantity": i.quantity,
                    "unit": i.unit,
                    "sort_order": i.sort_order,
                }
                for i in c.items
            ],
        }
        for c in crud.list_categories(db)
        ]
    shop_items = [
        {
            "id": i["id"],
            "category_id": i["category_id"],
            "name": i["name"],
            "quantity": i["quantity"],
            "unit": i["unit"],
        }
        for c in categories
        for i in c["items"]
    ]
    lists = crud.list_shopping_lists(db)
    return templates.TemplateResponse("index.html", {
        "request": request,
        "recipes": recipes,
        "categories": categories,
        "shop_items": shop_items,
        "lists": lists,
    })


@app.get("/recipes", response_class=HTMLResponse)
def recipes_page(request: Request, db: Session = Depends(get_db)):
    recipes = crud.list_recipes(db)
    categories = crud.list_categories(db)
    shop_items = [
        {
            "id": i.id,
            "category_id": i.category_id,
            "name": i.name,
            "quantity": i.quantity,
            "unit": i.unit,
        }
        for c in categories
        for i in c.items
    ]
    return templates.TemplateResponse("recipes.html", {"request": request, "recipes": recipes, "shop_items": shop_items})


@app.get("/shopping-lists/{list_id}", response_class=HTMLResponse)
def shopping_list_detail(request: Request, list_id: int, db: Session = Depends(get_db)):
    shopping_list = crud.get_shopping_list(db, list_id)
    if not shopping_list:
        raise HTTPException(status_code=404, detail="Shopping list not found")
    recipes = crud.list_recipes(db)
    return templates.TemplateResponse("list.html", {"request": request, "list": shopping_list, "recipes": recipes})


# API routes: Recipes

@app.post("/api/recipes", response_model=schemas.RecipeOut)
def api_create_recipe(recipe: schemas.RecipeCreate, db: Session = Depends(get_db)):
    return crud.create_recipe(db, recipe)


@app.get("/api/recipes", response_model=List[schemas.RecipeOut])
def api_list_recipes(db: Session = Depends(get_db)):
    return crud.list_recipes(db)


@app.get("/api/recipes/{recipe_id}", response_model=schemas.RecipeOut)
def api_get_recipe(recipe_id: int, db: Session = Depends(get_db)):
    recipe = crud.get_recipe(db, recipe_id)
    if not recipe:
        raise HTTPException(status_code=404, detail="Recipe not found")
    return recipe


@app.put("/api/recipes/{recipe_id}", response_model=schemas.RecipeOut)
def api_update_recipe(recipe_id: int, recipe: schemas.RecipeUpdate, db: Session = Depends(get_db)):
    updated = crud.update_recipe(db, recipe_id, recipe)
    if not updated:
        raise HTTPException(status_code=404, detail="Recipe not found")
    return updated


@app.delete("/api/recipes/{recipe_id}")
def api_delete_recipe(recipe_id: int, db: Session = Depends(get_db)):
    deleted = crud.delete_recipe(db, recipe_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Recipe not found")
    return {"ok": True}


# API routes: Shopping lists

@app.post("/api/shopping-lists/preview", response_model=schemas.ShoppingListOut)
def api_preview_shopping_list(data: schemas.ShoppingListCreate, db: Session = Depends(get_db)):
    return crud.preview_shopping_list(db, data)


@app.post("/api/shopping-lists", response_model=schemas.ShoppingListOut)
def api_create_shopping_list(data: schemas.ShoppingListCreate, db: Session = Depends(get_db)):
    return crud.create_shopping_list(db, data)


@app.get("/api/shopping-lists", response_model=List[schemas.ShoppingListOut])
def api_list_shopping_lists(db: Session = Depends(get_db)):
    return crud.list_shopping_lists(db)


@app.get("/api/shopping-lists/{list_id}", response_model=schemas.ShoppingListOut)
def api_get_shopping_list(list_id: int, db: Session = Depends(get_db)):
    shopping_list = crud.get_shopping_list(db, list_id)
    if not shopping_list:
        raise HTTPException(status_code=404, detail="Shopping list not found")
    return shopping_list


@app.put("/api/shopping-lists/{list_id}", response_model=schemas.ShoppingListOut)
def api_update_shopping_list(list_id: int, update: schemas.ShoppingListUpdate, db: Session = Depends(get_db)):
    updated = crud.update_shopping_list(db, list_id, update)
    if not updated:
        raise HTTPException(status_code=404, detail="Shopping list not found")
    return updated


@app.delete("/api/shopping-lists/{list_id}")
def api_delete_shopping_list(list_id: int, db: Session = Depends(get_db)):
    deleted = crud.delete_shopping_list(db, list_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Shopping list not found")
    return {"ok": True}


@app.post("/api/shopping-lists/{list_id}/items", response_model=schemas.ShoppingListItemOut)
def api_add_list_item(list_id: int, item: schemas.ShoppingListItemCreate, db: Session = Depends(get_db)):
    return crud.add_item_to_list(db, list_id, item)


@app.put("/api/shopping-lists/{list_id}/items/{item_id}", response_model=schemas.ShoppingListItemOut)
def api_update_list_item(item_id: int, update: schemas.ShoppingListItemUpdate, db: Session = Depends(get_db)):
    updated = crud.update_list_item(db, item_id, update)
    if not updated:
        raise HTTPException(status_code=404, detail="Item not found")
    return updated


@app.delete("/api/shopping-lists/{list_id}/items/{item_id}")
def api_delete_list_item(item_id: int, db: Session = Depends(get_db)):
    deleted = crud.delete_list_item(db, item_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Item not found")
    return {"ok": True}


# Export

@app.get("/api/shopping-lists/{list_id}/export.md", response_class=PlainTextResponse)
def export_shopping_list(list_id: int, db: Session = Depends(get_db)):
    shopping_list = crud.get_shopping_list(db, list_id)
    if not shopping_list:
        raise HTTPException(status_code=404, detail="Shopping list not found")

    lines = [f"# {shopping_list.name}", ""]

    required = [item for item in shopping_list.items if not item.optional and not item.acquired]
    optional = [item for item in shopping_list.items if item.optional and not item.acquired]
    acquired = [item for item in shopping_list.items if item.acquired]

    def fmt(item):
        qty = f"{item.quantity:g} " if item.quantity else ""
        unit = f"{item.unit} " if item.unit else ""
        notes = f" ({item.notes})" if item.notes else ""
        return f"- [ ] {qty}{unit}{item.name}{notes}"

    if required:
        lines.append("## Required")
        lines.extend(fmt(item) for item in required)
        lines.append("")

    if optional:
        lines.append("## Optional")
        lines.extend(fmt(item) for item in optional)
        lines.append("")

    if acquired:
        lines.append("## Already have")
        lines.extend(fmt(item).replace("[ ]", "[x]") for item in acquired)
        lines.append("")

    content = "\n".join(lines)
    filename = f"{shopping_list.name.replace(' ', '_').lower()}.md"
    return Response(
        content,
        media_type="text/markdown",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


# API routes: Categories & Shop items

@app.post("/api/categories", response_model=schemas.CategoryOut)
def api_create_category(category: schemas.CategoryCreate, db: Session = Depends(get_db)):
    return crud.create_category(db, category)


@app.get("/api/categories", response_model=List[schemas.CategoryOut])
def api_list_categories(db: Session = Depends(get_db)):
    return crud.list_categories(db)


@app.put("/api/categories/{category_id}", response_model=schemas.CategoryOut)
def api_update_category(category_id: int, update: schemas.CategoryUpdate, db: Session = Depends(get_db)):
    updated = crud.update_category(db, category_id, update)
    if not updated:
        raise HTTPException(status_code=404, detail="Category not found")
    return updated


@app.delete("/api/categories/{category_id}")
def api_delete_category(category_id: int, db: Session = Depends(get_db)):
    deleted = crud.delete_category(db, category_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Category not found")
    return {"ok": True}


@app.post("/api/shop-items", response_model=schemas.ShopItemOut)
def api_create_shop_item(item: schemas.ShopItemCreate, db: Session = Depends(get_db)):
    return crud.create_shop_item(db, item)


@app.get("/api/shop-items", response_model=List[schemas.ShopItemOut])
def api_list_shop_items(db: Session = Depends(get_db)):
    return crud.list_shop_items(db)


@app.put("/api/shop-items/{item_id}", response_model=schemas.ShopItemOut)
def api_update_shop_item(item_id: int, update: schemas.ShopItemUpdate, db: Session = Depends(get_db)):
    updated = crud.update_shop_item(db, item_id, update)
    if not updated:
        raise HTTPException(status_code=404, detail="Item not found")
    return updated


@app.delete("/api/shop-items/{item_id}")
def api_delete_shop_item(item_id: int, db: Session = Depends(get_db)):
    deleted = crud.delete_shop_item(db, item_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Item not found")
    return {"ok": True}


# Seed endpoint for convenience

@app.post("/api/seed")
def api_seed(db: Session = Depends(get_db)):
    recipe_count = seed.load_seed_data(db)
    shop_count = seed.load_shop_seed_data(db)
    return {"recipes_seeded": recipe_count, "shop_items_seeded": shop_count}