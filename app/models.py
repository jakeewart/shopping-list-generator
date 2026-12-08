import datetime
from sqlalchemy import Column, Integer, String, Text, Float, Boolean, ForeignKey, DateTime, UniqueConstraint
from sqlalchemy.orm import relationship
from app.database import Base


class Category(Base):
    __tablename__ = "categories"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, nullable=False, unique=True)
    sort_order = Column(Integer, default=0)

    items = relationship("ShopItem", back_populates="category", cascade="all, delete-orphan", order_by="ShopItem.sort_order")


class ShopItem(Base):
    __tablename__ = "shop_items"

    id = Column(Integer, primary_key=True, index=True)
    category_id = Column(Integer, ForeignKey("categories.id"), nullable=False)
    name = Column(String, nullable=False)
    quantity = Column(Float, nullable=True)
    unit = Column(String, nullable=True)
    sort_order = Column(Integer, default=0)

    category = relationship("Category", back_populates="items")
    list_items = relationship("ShoppingListItem", back_populates="shop_item")


class Recipe(Base):
    __tablename__ = "recipes"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, nullable=False)
    source = Column(String, nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    ingredients = relationship("Ingredient", back_populates="recipe", cascade="all, delete-orphan")
    list_items = relationship("ShoppingListItem", back_populates="recipe")


class Ingredient(Base):
    __tablename__ = "ingredients"

    id = Column(Integer, primary_key=True, index=True)
    recipe_id = Column(Integer, ForeignKey("recipes.id"), nullable=False)
    shop_item_id = Column(Integer, ForeignKey("shop_items.id"), nullable=True)
    name = Column(String, nullable=False)
    quantity = Column(Float, nullable=True)
    unit = Column(String, nullable=True)
    notes = Column(String, nullable=True)
    optional = Column(Boolean, default=False)
    restock = Column(String, default="always")
    recipe = relationship("Recipe", back_populates="ingredients")
    shop_item = relationship("ShopItem")

    __table_args__ = (UniqueConstraint("recipe_id", "name", "unit", name="uix_recipe_ingredient"),)


class ShoppingList(Base):
    __tablename__ = "shopping_lists"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, nullable=False)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    exported_at = Column(DateTime, nullable=True)

    items = relationship("ShoppingListItem", back_populates="shopping_list", cascade="all, delete-orphan")


class ShoppingListItem(Base):
    __tablename__ = "shopping_list_items"

    id = Column(Integer, primary_key=True, index=True)
    shopping_list_id = Column(Integer, ForeignKey("shopping_lists.id"), nullable=True)
    ingredient_id = Column(Integer, ForeignKey("ingredients.id"), nullable=True)
    recipe_id = Column(Integer, ForeignKey("recipes.id"), nullable=True)
    shop_item_id = Column(Integer, ForeignKey("shop_items.id"), nullable=True)
    name = Column(String, nullable=False)
    quantity = Column(Float, nullable=True)
    unit = Column(String, nullable=True)
    notes = Column(String, nullable=True)
    optional = Column(Boolean, default=False)
    acquired = Column(Boolean, default=False)
    is_manual = Column(Boolean, default=False)

    shopping_list = relationship("ShoppingList", back_populates="items")
    ingredient = relationship("Ingredient")
    recipe = relationship("Recipe", back_populates="list_items")
    shop_item = relationship("ShopItem", back_populates="list_items")

    __table_args__ = (UniqueConstraint("shopping_list_id", "name", "unit", name="uix_list_item"),)
