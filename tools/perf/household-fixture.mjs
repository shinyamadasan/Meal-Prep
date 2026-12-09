// tools/perf/household-fixture.mjs — synthetic household shaped like the real one (TASK-121).
// Test tooling only. Counts, field sets and approximate byte weights mirror the owner's household
// as measured 2026-12-05 (77 recipes ~1.9 KB each, 97 pantry lots incl. staples, 54 grocery rows,
// 12 flavors, tombstones, ready food, consumption facts). Every value is synthetic; no real record
// is copied. Deterministic for a given `today` so before/after runs see identical data.

const FOODS = [
  ['Chicken Thigh', 'Protein', 'g'], ['Chicken Breast', 'Protein', 'g'], ['Ground Pork', 'Protein', 'g'],
  ['Beef Brisket', 'Protein', 'g'], ['Salmon Fillet', 'Protein', 'g'], ['Shrimp', 'Protein', 'g'], ['Eggs', 'Protein', 'pcs'],
  ['Tofu', 'Protein', 'g'], ['Onion', 'Produce', 'pcs'], ['Garlic', 'Produce', 'cloves'], ['Ginger', 'Produce', 'g'],
  ['Carrot', 'Produce', 'pcs'], ['Potato', 'Produce', 'pcs'], ['Tomato', 'Produce', 'pcs'], ['Bell Pepper', 'Produce', 'pcs'],
  ['Cabbage', 'Produce', 'g'], ['Spinach', 'Produce', 'g'], ['Green Beans', 'Produce', 'g'], ['Eggplant', 'Produce', 'pcs'],
  ['Rice', 'Grains', 'cups'], ['Pasta', 'Grains', 'g'], ['Rice Noodles', 'Grains', 'g'], ['Bread', 'Grains', 'slices'],
  ['Soy Sauce', 'Condiments', 'tbsp'], ['Fish Sauce', 'Condiments', 'tbsp'], ['Oyster Sauce', 'Condiments', 'tbsp'],
  ['Vinegar', 'Condiments', 'tbsp'], ['Coconut Milk', 'Dairy', 'ml'], ['Milk', 'Dairy', 'ml'], ['Butter', 'Dairy', 'g'],
  ['Cheddar Cheese', 'Dairy', 'g'], ['Olive Oil', 'Oils', 'tbsp'], ['Cooking Oil', 'Oils', 'tbsp'], ['Salt', 'Spices', 'tsp'],
  ['Black Pepper', 'Spices', 'tsp'], ['Paprika', 'Spices', 'tsp'], ['Cumin', 'Spices', 'tsp'], ['Bay Leaf', 'Spices', 'pcs'],
  ['Brown Sugar', 'Baking', 'tbsp'], ['Flour', 'Baking', 'cups'], ['Calamansi', 'Produce', 'pcs'], ['Lemongrass', 'Produce', 'stalks']
];
const CATEGORIES = ['breakfast', 'lunch', 'dinner', 'snack'];
const LOREM = 'Heat the pan over medium heat and add the aromatics, stirring until fragrant. Add the protein and sear until ' +
  'browned on all sides. Pour in the sauce and simmer, covered, until tender and the liquid has reduced. Adjust seasoning, ' +
  'rest for five minutes and portion into containers for the fridge or freezer. ';

let seed = 1;
const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const pick = (list) => list[Math.floor(rand() * list.length)];
const day = (today, offset) => { const d = new Date(today + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + offset); return d.toISOString().slice(0, 10); };

export function householdFixture(today = new Date().toISOString().slice(0, 10)) {
  seed = 20261205;
  const stamp = today + 'T08:00:00.000Z';
  const recipes = [];
  for (let i = 0; i < 77; i++) {
    const ingredients = [];
    const n = 6 + Math.floor(rand() * 7);
    for (let j = 0; j < n; j++) {
      const [name, category, unit] = pick(FOODS);
      ingredients.push({ name, category, unit, baseQuantity: Math.round(rand() * 400) / 2 + 1 });
    }
    recipes.push({
      id: 1700000000000 + i, name: `Synthetic ${pick(['Adobo', 'Stew', 'Stir Fry', 'Curry', 'Soup', 'Bake', 'Noodles', 'Salad'])} ${i + 1}`,
      category: CATEGORIES[i % 4], baseServings: 4, currentServings: 4, basePrepTime: 10 + (i % 4) * 5, baseCookTime: 15 + (i % 6) * 10,
      fridgeLife: 3 + (i % 3), freezerLife: 60, effort: pick(['low', 'medium', 'high']), tags: i % 3 ? ['meal-prep'] : ['quick', 'meal-prep'],
      equipment: i % 2 ? ['pan'] : [], baseIngredients: ingredients, instructions: LOREM.repeat(1 + (i % 2)),
      storageNotes: 'Cool quickly, refrigerate in shallow containers, reheat until steaming.',
      nutritionPerServing: { calories: 350 + i, protein: 25, carbs: 30, fat: 12, fiber: 4, sodium: 600 },
      mealBalance: { protein: true, vegetables: i % 2 === 0, carb: i % 3 !== 0 }, activeTime: null, updatedAt: stamp
    });
  }
  const pantry = [];
  for (let i = 0; i < 97; i++) {
    const [name, category, unit] = FOODS[i % FOODS.length];
    const storage = i % 5 === 0 ? 'freezer' : i % 3 === 0 ? 'counter' : 'fridge';
    const staple = category === 'Spices' || category === 'Condiments' || category === 'Oils';
    const bought = day(today, -Math.floor(rand() * 9));
    pantry.push(Object.assign({ id: 1710000000000 + i, name: i < FOODS.length ? name : `${name} ${Math.floor(i / FOODS.length) + 1}`,
      category, unit, storage, purchaseDate: bought, shelfLifeDays: storage === 'freezer' ? 90 : 7, expiryDate: day(bought, 7),
      dateMode: i % 4 ? 'bought' : 'expiry', updatedAt: stamp },
    staple ? { quantity: null, staple: true, stockLevel: pick(['plenty', 'low', 'plenty']) } : { quantity: 1 + Math.floor(rand() * 5) }));
  }
  const groceryList = [];
  for (let i = 0; i < 54; i++) {
    const [name, category, unit] = FOODS[(i * 7) % FOODS.length];
    groceryList.push({ id: 1720000000000 + i, name, category, unit, quantity: 1 + (i % 3), checked: i % 6 === 0,
      sources: [`Synthetic Stew ${1 + (i % 9)}`], updatedAt: stamp });
  }
  const flavors = [];
  for (let i = 0; i < 12; i++) {
    flavors.push({ id: `flavor-${i}`, name: `Synthetic Sauce ${i + 1}`, category: 'sauce', baseServings: 6, currentServings: 6,
      basePrepTime: 10, baseCookTime: 20, activeTime: 15, fridgeLife: 7, freezerLife: 90, effort: 'low', favorite: i % 4 === 0,
      preparationStyle: 'batch', tags: ['sauce'], equipment: ['pot'], highlights: ['Freezer friendly'], worksWith: [],
      ingredients: FOODS.slice(i, i + 7).map(([name, category, unit]) => ({ name, category, unit, baseQuantity: 2 })),
      instructions: LOREM.repeat(2), storageNotes: 'Freeze in portions.', adaptationNotes: 'Synthetic.', photo: null,
      source: { kind: 'synthetic', book: 'Synthetic', author: 'Synthetic', page: i + 1, adaptedFrom: null, verifiedFrom: 'fixture', verifiedAt: stamp },
      mealBalance: { protein: false, vegetables: true, carb: false }, updatedAt: stamp });
  }
  const tomb = (prefix, n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`${prefix}${i}`, day(today, -20) + 'T00:00:00.000Z']));
  const weeklyPlan = Object.fromEntries(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
    .map((d, i) => [d, { breakfast: null, lunch: i % 2 ? recipes[i].id : null, dinner: recipes[i + 7].id, snacks: [] }]));
  return {
    recipes, pantry, groceryList, flavors,
    preparedFlavors: [{ id: 'pf-0', flavorId: 'flavor-0', storage: 'freezer', preparedAt: day(today, -3), portionsInitial: 6,
      portionsRemaining: 4, expiresAt: null, updatedAt: stamp }],
    // Shape of the household's real ready food: leftovers without portion tracking or a recipe link.
    cookedMeals: [0, 1].map((i) => ({ id: `cm-${i}`, recipeId: null, name: recipes[i].name, source: 'leftovers', storage: 'fridge',
      cookedDate: day(today, -1), fridgeLife: 3, freezerLife: 90, initialPortions: null, portionsRemaining: null, updatedAt: stamp })),
    mealConsumptions: [0, 1, 2, 3, 4].map((i) => ({ id: `mc_00000000-0000-4000-8000-00000000000${i}`, cookedMealId: `c${i}`,
      recipeId: recipes[0].id, mealName: recipes[0].name, portionsConsumed: 1, consumedAt: day(today, -1) + 'T12:0' + i + ':00.000Z' })),
    mealConsumptionConflicts: [],
    cookHistory: [0, 1].map((i) => ({ recipeId: String(recipes[i].id), recipeName: recipes[i].name, date: day(today, -1), servings: 4 })),
    plannedBatches: [0, 1, 2, 3, 4].map((i) => ({ id: `pb-${i}`, recipeId: String(recipes[i].id), servings: 4, addedAt: stamp })),
    recentRecipes: recipes.slice(0, 8).map((r) => r.id), weeklyPlan,
    deletions: { pantry: tomb('p', 55), recipes: tomb('r', 2), cookedMeals: tomb('c', 24), flavors: {}, preparedFlavors: {},
      customHacks: {}, customIngredients: {}, userIngredients: {} },
    nutritionGoals: { calories: 2000, protein: 120, carbs: 200, fat: 70, fiber: 30, sodium: 2300 },
    customIngredients: [], customHacks: [], userIngredients: [], myStores: [], customStores: [], ingredientPrices: {},
    inventoryVerifiedAt: null, prepModeSession: null, version: 37460, lastSaved: stamp, lastUpdated: stamp
  };
}
