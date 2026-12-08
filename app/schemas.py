import datetime
from typing import Optional, List, Dict
from pydantic import BaseModel, ConfigDict, field_validator


class CategoryBase(BaseModel):
    name: str
    sort_order: int = 0


class CategoryCreate(CategoryBase):
    pass


class CategoryUpdate(BaseModel):
    name: Optional[str] = None
    sort_order: Optional[int] = None


class CategoryOut(CategoryBase):
    id: int
    items: List["ShopItemOut"] = []

    model_config = ConfigDict(from_attributes=True)


class ShopItemBase(BaseModel):
    name: str
    quantity: Optional[float] = None
    unit: Optional[str] = None
    sort_order: int = 0


class ShopItemCreate(ShopItemBase):
    category_id: int


class ShopItemUpdate(BaseModel):
    name: Optional[str] = None
    quantity: Optional[float] = None
    unit: Optional[str] = None
    category_id: Optional[int] = None
    sort_order: Optional[int] = None


class ShopItemOut(ShopItemBase):
    id: int
    category_id: int

    model_config = ConfigDict(from_attributes=True)


class IngredientBase(BaseModel):
    name: str
    quantity: Optional[float] = None
    unit: Optional[str] = None
    notes: Optional[str] = None
    optional: bool = False
    shop_item_id: Optional[int] = None
    restock: str = "always"

    @field_validator("restock")
    @classmethod
    def validate_restock(cls, v):
        v = (v or "always").lower()
        if v not in {"always", "check"}:
            raise ValueError("restock must be 'always' or 'check'")
        return v


class IngredientCreate(IngredientBase):
    pass


class IngredientUpdate(IngredientBase):
    pass


class IngredientOut(IngredientBase):
    id: int
    recipe_id: int
    model_config = ConfigDict(from_attributes=True)


class RecipeBase(BaseModel):
    name: str
    source: Optional[str] = None
    notes: Optional[str] = None


class RecipeCreate(RecipeBase):
    ingredients: List[IngredientCreate]


class RecipeUpdate(RecipeBase):
    ingredients: Optional[List[IngredientCreate]] = None


class RecipeOut(RecipeBase):
    id: int
    ingredients: List[IngredientOut]

    model_config = ConfigDict(from_attributes=True)
class RecipeSummary(BaseModel):
    id: int
    name: str

    model_config = ConfigDict(from_attributes=True)


class ShoppingListItemBase(BaseModel):
    name: str
    quantity: Optional[float] = None
    unit: Optional[str] = None
    notes: Optional[str] = None
    optional: bool = False
    acquired: bool = False


class ShoppingListItemCreate(ShoppingListItemBase):
    ingredient_id: Optional[int] = None
    recipe_id: Optional[int] = None
    shop_item_id: Optional[int] = None
    is_manual: bool = False


class ShoppingListItemUpdate(BaseModel):
    name: Optional[str] = None
    quantity: Optional[float] = None
    unit: Optional[str] = None
    notes: Optional[str] = None
    optional: Optional[bool] = None
    acquired: Optional[bool] = None


class ShoppingListItemOut(ShoppingListItemBase):
    id: Optional[int] = None
    shopping_list_id: Optional[int]
    ingredient_id: Optional[int]
    recipe_id: Optional[int]
    shop_item_id: Optional[int]
    is_manual: bool

    model_config = ConfigDict(from_attributes=True)


class ShoppingListBase(BaseModel):
    name: str


class ShoppingListCreate(BaseModel):
    name: Optional[str] = None
    recipe_counts: Dict[int, int] = {}
    item_counts: Dict[int, int] = {}
    recipe_ingredient_inclusions: Dict[int, List[int]] = {}

    @field_validator("recipe_counts", "item_counts")
    @classmethod
    def validate_counts(cls, v):
        return {int(k): int(val) for k, val in v.items() if int(val) > 0}

    @field_validator("recipe_ingredient_inclusions")
    @classmethod
    def validate_inclusions(cls, v):
        return {int(k): [int(i) for i in val] for k, val in v.items()}


class ShoppingListUpdate(BaseModel):
    name: Optional[str] = None


class ShoppingListOut(ShoppingListBase):
    id: Optional[int] = None
    created_at: Optional[datetime.datetime] = None
    exported_at: Optional[datetime.datetime] = None
    items: List[ShoppingListItemOut]

    model_config = ConfigDict(from_attributes=True)


class RecipeSelection(BaseModel):
    recipe_counts: Dict[int, int]
    item_counts: Dict[int, int]
    list_name: Optional[str] = None


class RecipeSeed(BaseModel):
    recipes: List[RecipeCreate]


class ShopSeed(BaseModel):
    categories: List[CategoryCreate]
    items: List[ShopItemCreate]

