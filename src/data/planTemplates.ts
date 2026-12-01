import type { PlanKind } from '../domain/plans';

/**
 * Starter plans, written in the same text format the importer reads, so they double as examples.
 * General and conservative on purpose: anyone can start them, and every one says to adjust to you.
 */
export interface PlanTemplate {
  id: string;
  kind: PlanKind;
  name: string;
  blurb: string;
  level: 'Beginner' | 'Intermediate' | 'Any';
  equipment: string;
  text: string;
}

export const PLAN_SAFETY =
  'General guidance, not medical, dietary or physio advice. Start lighter than you think, stop if something hurts (sharp pain, dizziness, chest pain), and check with a doctor or dietitian if you have a health condition, are pregnant, or are coming back from injury. Rest and illness always count as valid days off.';

export const PLAN_TEMPLATES: PlanTemplate[] = [
  {
    id: 'full-body-3',
    kind: 'workout',
    name: 'Full body, 3 days a week',
    blurb: 'The classic first plan: every main movement, three times a week, with a rest day between.',
    level: 'Beginner',
    equipment: 'Gym or dumbbells',
    text: `# Full body, 3 days a week
Add a little weight or one rep when every set feels solid. Warm up for 5 minutes first.

## Monday – Full body A
- 18:00 Goblet squat 3x10 (rest 90s)
- Dumbbell bench press 3x10 (rest 90s)
- One-arm dumbbell row 3x10 each side (rest 60s)
- Romanian deadlift 3x10 (rest 90s)
- Plank 3x30 sec

## Wednesday – Full body B
- 18:00 Split squat 3x8 each leg (rest 90s)
- Overhead press 3x8 (rest 90s)
- Lat pulldown 3x10 (rest 60s)
- Hip thrust 3x10 (rest 60s)
- Side plank 3x20 sec

## Friday – Full body A
- 18:00 Goblet squat 3x10 (rest 90s)
- Dumbbell bench press 3x10 (rest 90s)
- One-arm dumbbell row 3x10 each side (rest 60s)
- Romanian deadlift 3x10 (rest 90s)
- Walk 20 min
`,
  },
  {
    id: 'bodyweight-home',
    kind: 'workout',
    name: 'Home workout, no equipment',
    blurb: 'Bodyweight only, 25 minutes, four days a week. Make it harder by slowing each rep down.',
    level: 'Beginner',
    equipment: 'None',
    text: `# Home workout, no equipment
Do each block as a circuit. Rest a minute between rounds.

## Monday – Lower body
- 07:00 Squats 3x15 (rest 60s)
- Reverse lunges 3x10 each leg
- Glute bridge 3x15
- Wall sit 3x30 sec

## Tuesday – Upper body
- 07:00 Push-ups 3x10 (on knees or a bench if needed)
- Chair dips 3x10
- Superman hold 3x20 sec
- Plank shoulder taps 3x20

## Thursday – Full body
- 07:00 Burpees 3x8
- Squat to calf raise 3x15
- Mountain climbers 3x30 sec
- Dead bug 3x10 each side

## Saturday – Easy cardio
- 08:00 Brisk walk or easy jog 30 min
- Stretch 10 min
`,
  },
  {
    id: 'ppl',
    kind: 'workout',
    name: 'Push, pull, legs',
    blurb: 'A repeating 4-day cycle for gym-goers ready for more volume. Runs on any days you like.',
    level: 'Intermediate',
    equipment: 'Gym',
    text: `# Push, pull, legs
Each day follows the last, whatever the weekday. Day 4 is rest.

Day 1: Push
- 18:00 Bench press 4x6-8 (rest 2 min)
- Overhead press 3x8 (rest 90s)
- Incline dumbbell press 3x10
- Lateral raise 3x12-15
- Triceps pushdown 3x12

Day 2: Pull
- 18:00 Deadlift 3x5 (rest 3 min)
- Pull-ups 4x6-10 (rest 2 min)
- Barbell row 3x8
- Face pull 3x15
- Biceps curl 3x12

Day 3: Legs
- 18:00 Back squat 4x6-8 (rest 2 min)
- Romanian deadlift 3x8
- Leg press 3x12
- Leg curl 3x12
- Calf raise 4x15

Day 4: Rest
`,
  },
  {
    id: 'upper-lower',
    kind: 'workout',
    name: 'Upper / lower, 4 days',
    blurb: 'Two upper and two lower days a week: a balanced split that fits a working week.',
    level: 'Intermediate',
    equipment: 'Gym',
    text: `# Upper / lower, 4 days

## Monday – Upper
- 18:00 Bench press 4x6 (rest 2 min)
- Barbell row 4x8
- Overhead press 3x8
- Lat pulldown 3x10

## Tuesday – Lower
- 18:00 Back squat 4x6 (rest 2 min)
- Romanian deadlift 3x8
- Walking lunges 3x10 each leg
- Hanging knee raise 3x12

## Thursday – Upper
- 18:00 Incline press 4x8
- Pull-ups 4x6-10
- Dumbbell shoulder press 3x10
- Cable row 3x12

## Friday – Lower
- 18:00 Deadlift 3x5 (rest 3 min)
- Front squat 3x8
- Hip thrust 3x10
- Calf raise 4x15
`,
  },
  {
    id: 'walk-run',
    kind: 'workout',
    name: 'Walk–run starter',
    blurb: 'From walking to running 20 minutes, three days a week. Repeat any week that felt hard.',
    level: 'Beginner',
    equipment: 'Shoes',
    text: `# Walk–run starter
Week 1: run 1 min, walk 2 min. Each week, add a minute of running and take one off walking until you can run 20 minutes. Talk-test pace: you should be able to speak in sentences.

## Tuesday
- 07:00 Warm-up walk 5 min
- Run 1 min / walk 2 min, repeat 6 times
- Cool-down walk 5 min

## Thursday
- 07:00 Warm-up walk 5 min
- Run 1 min / walk 2 min, repeat 6 times
- Cool-down walk 5 min

## Saturday
- 08:00 Warm-up walk 5 min
- Run 1 min / walk 2 min, repeat 7 times
- Cool-down walk 5 min
`,
  },
  {
    id: 'mobility-daily',
    kind: 'workout',
    name: 'Ten-minute daily mobility',
    blurb: 'A short routine for stiff desk days. Gentle, every day, no equipment.',
    level: 'Any',
    equipment: 'None',
    text: `# Ten-minute daily mobility
Move slowly and breathe. Nothing should hurt.

Every day
- 07:15 Cat–cow 10 reps
- World's greatest stretch 5 each side
- Hip flexor stretch 45 sec each side
- Thoracic rotations 8 each side
- Deep squat hold 60 sec
- Neck and shoulder rolls 1 min
`,
  },
  {
    id: 'balanced-week',
    kind: 'diet',
    name: 'Balanced week',
    blurb: 'Three meals and a snack, built on the plate method: half veg, a quarter protein, a quarter carbs.',
    level: 'Any',
    equipment: 'Basic kitchen',
    text: `# Balanced week
Water: 8 glasses
Portions are yours to set: eat until comfortably full. Swap any meal for another from the week.

## Monday
- 07:30 Breakfast: oats, milk, banana, nuts
- 12:30 Lunch: chicken wrap, salad, yoghurt
- 15:30 Snack: apple, cheese
- 18:30 Dinner: salmon, rice, broccoli

## Tuesday
- 07:30 Breakfast: eggs, wholegrain toast, tomato
- 12:30 Lunch: leftover salmon rice bowl, spinach
- 15:30 Snack: hummus, carrot sticks
- 18:30 Dinner: lentil bolognese, pasta, side salad

## Wednesday
- 07:30 Breakfast: Greek yoghurt, berries, muesli
- 12:30 Lunch: lentil bolognese, pasta
- 15:30 Snack: banana, peanut butter
- 18:30 Dinner: chicken stir-fry, noodles, mixed vegetables

## Thursday
- 07:30 Breakfast: oats, milk, berries
- 12:30 Lunch: tuna salad sandwich, fruit
- 15:30 Snack: yoghurt, nuts
- 18:30 Dinner: beef tacos, beans, salsa, lettuce

## Friday
- 07:30 Breakfast: eggs, wholegrain toast, avocado
- 12:30 Lunch: chicken and vegetable soup, bread
- 15:30 Snack: apple, cheese
- 18:30 Dinner: homemade pizza, side salad

## Saturday
- 08:30 Breakfast: pancakes, berries, yoghurt
- 13:00 Lunch: chicken salad bowl, quinoa
- 18:30 Dinner: grilled fish, potatoes, green beans

## Sunday
- 08:30 Breakfast: omelette, mushrooms, toast
- 13:00 Lunch: roast vegetables, chickpeas, feta
- 18:30 Dinner: roast chicken, potatoes, carrots, peas
`,
  },
  {
    id: 'higher-protein',
    kind: 'diet',
    name: 'Higher-protein day',
    blurb: 'One repeatable day with protein at every meal, handy alongside a gym plan.',
    level: 'Any',
    equipment: 'Basic kitchen',
    text: `# Higher-protein day
Water: 8 glasses
Roughly 25–40 g protein per meal. Adjust portions to your size and appetite.

Every day
- 07:30 Breakfast: Greek yoghurt, oats, berries (30g protein)
- 12:30 Lunch: chicken, rice, mixed salad (40g protein)
- 15:30 Snack: boiled eggs, fruit (13g protein)
- 18:30 Dinner: lean beef or tofu, potatoes, vegetables (35g protein)
- 20:30 Evening snack: milk or cottage cheese (15g protein)
`,
  },
  {
    id: 'vegetarian-week',
    kind: 'diet',
    name: 'Vegetarian week',
    blurb: 'Meat-free meals with protein from eggs, dairy, beans, lentils and tofu.',
    level: 'Any',
    equipment: 'Basic kitchen',
    text: `# Vegetarian week
Water: 8 glasses

## Monday
- 07:30 Breakfast: oats, milk, banana, seeds
- 12:30 Lunch: chickpea salad, feta, wholegrain bread
- 18:30 Dinner: tofu stir-fry, brown rice, vegetables

## Tuesday
- 07:30 Breakfast: eggs, toast, spinach
- 12:30 Lunch: leftover tofu stir-fry
- 18:30 Dinner: bean chilli, rice, yoghurt

## Wednesday
- 07:30 Breakfast: Greek yoghurt, berries, granola
- 12:30 Lunch: bean chilli wrap
- 18:30 Dinner: lentil curry, rice, spinach

## Thursday
- 07:30 Breakfast: oats, milk, berries
- 12:30 Lunch: lentil curry, flatbread
- 18:30 Dinner: vegetable lasagne, salad

## Friday
- 07:30 Breakfast: eggs, avocado, toast
- 12:30 Lunch: vegetable lasagne
- 18:30 Dinner: halloumi, couscous, roast vegetables

## Saturday
- 08:30 Breakfast: smoothie, banana, peanut butter, milk
- 13:00 Lunch: falafel, hummus, salad, pita
- 18:30 Dinner: mushroom risotto, peas

## Sunday
- 08:30 Breakfast: omelette, cheese, tomato
- 13:00 Lunch: soup, beans, bread
- 18:30 Dinner: black bean burgers, sweet potato, coleslaw
`,
  },
  {
    id: 'meal-prep',
    kind: 'diet',
    name: 'Cook twice a week',
    blurb: 'Batch-cook on Sunday and Wednesday, then just reheat. Built for busy weeks.',
    level: 'Any',
    equipment: 'Containers',
    text: `# Cook twice a week
Water: 8 glasses
Cook a big batch on Sunday and Wednesday evenings; keep cooked food in the fridge for up to 3 days and freeze the rest.

## Sunday
- 16:00 Batch cook: chicken thighs, rice, roast vegetables, boiled eggs
- 18:30 Dinner: chicken, rice, roast vegetables

## Monday
- 07:30 Breakfast: overnight oats, berries
- 12:30 Lunch: chicken, rice, roast vegetables
- 18:30 Dinner: chicken, rice, roast vegetables, salad

## Tuesday
- 07:30 Breakfast: boiled eggs, toast, fruit
- 12:30 Lunch: chicken, rice, roast vegetables
- 18:30 Dinner: frozen batch from last week, salad

## Wednesday
- 07:30 Breakfast: overnight oats, banana
- 12:30 Lunch: chicken, rice, roast vegetables
- 17:30 Batch cook: beef mince chilli, beans, pasta, steamed greens
- 18:30 Dinner: chilli, pasta

## Thursday
- 07:30 Breakfast: yoghurt, granola
- 12:30 Lunch: chilli, pasta
- 18:30 Dinner: chilli, rice, steamed greens

## Friday
- 07:30 Breakfast: overnight oats, berries
- 12:30 Lunch: chilli, pasta
- 18:30 Dinner: eat out or something fresh

## Saturday
- 08:30 Breakfast: eggs, toast, tomato
- 13:00 Lunch: leftovers or sandwich
- 18:30 Dinner: something fresh
`,
  },
];
