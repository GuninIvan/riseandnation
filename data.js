// Стратег Гейм · data.js — Описания игры: константы, таблицы построек, ресурсов, товаров; детерминированный шум и помощники.


// ======================= ШУМ И СЛУЧАЙНОСТЬ (детерминированные) =======================
function mulberry32(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function ihash(x, y, s) { let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1442695041)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; }
function vnoise(x, y, s) { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = ihash(xi, yi, s), b = ihash(xi + 1, yi, s), c = ihash(xi, yi + 1, s), d = ihash(xi + 1, yi + 1, s); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; }
function fbm(x, y, s) { let t = 0, a = 0.5, f = 1, n = 0; for (let o = 0; o < 4; o++) { t += a * vnoise(x * f, y * f, s + o * 31); n += a; a *= 0.5; f *= 2; } return t / n; }
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, k) => a + (b - a) * k;
const sstep = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
const bump = (d, r) => d < r ? (1 - (d / r) ** 2) ** 2 : 0;
const dist = (a, b, c, d) => Math.hypot(a - c, b - d);
function distSeg(px, py, ax, ay, bx, by) { const dx = bx - ax, dy = by - ay, t = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)); return Math.hypot(px - ax - t * dx, py - ay - t * dy); }

// ======================= ОПИСАНИЯ =======================
const N = 96, HALF = N / 2, DT = 0.5, RICH = 20, GAMECAP = 3 * RICH;
const RES = [['food', 'Еда', '#E3C35A'], ['wood', 'Дерево', '#8a6440'], ['stone', 'Камень', '#B8B2A2'], ['clay', 'Глина', '#B86A45'], ['copper', 'Медь', '#C77B3E'], ['gold', 'Золото', '#F2C14B'], ['knowledge', 'Знания', '#8FB4D8']];
const RES_NAME = Object.fromEntries(RES.map(([k, n]) => [k, n]));
const STARTS = [
  { key: 'forest', name: 'Лесной край', color: '#4e8a4a', at: [22, 30] },
  { key: 'mount', name: 'Горный край', color: '#c8862f', at: [70, 24] },
  { key: 'fert', name: 'Плодородный край', color: '#3e6bb0', at: [52, 70] }];
const MT_C = [80, 12], SMALL_HILL = [16, 22], MED_HILL = [60, 63];
const GOLD_VEINS = [[75, 17, 3], [46, 44, 2]];
const RIVER = [[57, 36], [55, 46], [50, 55], [45, 62], [44, 72], [46, 82], [45, 96]];
// rate — единиц в минуту на одного работника
const BUILD = {
  lumber: { cat: 'build', why: 'Дерево на всё. Ставьте не больше работников, чем лес выдержит', name: 'Лесопилка', key: '1', cost: { wood: 30 }, res: 'wood', out: 'wood', R: 3, rate: 13, maxW: 6, need: 'Нужен лес в радиусе 3' },
  quarry: { cat: 'build', why: 'Камень для храмов, застав и кузниц', name: 'Каменоломня', key: '2', cost: { wood: 30 }, res: 'stone', out: 'stone', R: 2, rate: 7, maxW: 6, need: 'Нужен камень в радиусе 2', steep: true },
  claypit: { know: 10, cat: 'build', why: 'Глина для роста домов, не кончается', name: 'Глиняный карьер', key: '3', cost: { wood: 20 }, res: 'clay', out: 'clay', R: 1, rate: 8, maxW: 4, need: 'Только у берега реки' },
  copper: { know: 50, cat: 'metal', why: 'Медь для инструментов и оружия', name: 'Медный рудник', key: '4', cost: { wood: 40, stone: 10 }, res: 'copper', out: 'copper', R: 2, rate: 3, maxW: 5, need: 'Нужна медная руда рядом', steep: true },
  goldmine: { know: 160, cat: 'metal', why: 'Золото: жалованье и налоги', name: 'Золотой рудник', key: '5', cost: { wood: 40, stone: 20 }, res: 'gold', out: 'gold', R: 2, rate: 1.2, maxW: 4, need: 'Нужна золотая жила рядом', steep: true },
  hunter: { cat: 'food', why: 'Быстрая еда из леса; с вырубкой дичь уходит', name: 'Охотник', key: '6', cost: { wood: 20 }, res: 'game', out: 'food', R: 4, rate: 6, maxW: 4, need: 'Нужна дичь в лесу рядом' },
  fisher: { cat: 'food', why: 'Еда у воды, рыба отрастает', name: 'Рыбак', key: '7', cost: { wood: 25 }, res: 'fish', out: 'food', R: 3, rate: 6, maxW: 4, need: 'Нужна вода с рыбой рядом' },
  gatherer: { cat: 'food', why: 'Немного еды с опушки, самый дешёвый', name: 'Собиратель', key: '8', cost: { wood: 15 }, res: 'berries', out: 'food', R: 3, rate: 5, maxW: 3, need: 'Нужны ягоды на опушке' },
  farm: { cat: 'food', why: 'Еда без истощения, почва устаёт мягко', name: 'Ферма', key: '9', cost: { wood: 25 }, res: 'fert', out: 'food', R: 1, rate: 9, maxW: 5, need: 'Нужна плодородная земля без леса' },
  road: { cat: 'home', why: 'Без дороги добыча не попадёт на склад', name: 'Дорога', key: 'q', cost: { wood: 2 }, need: 'Ведите от зданий к складу. Мост через реку: 6 дерева и 4 камня' },
  unroad: { cat: 'home', why: 'Убрать лишнюю дорогу', name: 'Убрать дорогу', key: 'c', cost: {}, need: 'Проведите по дороге, чтобы убрать её' },
  well: { know: 10, cat: 'home', why: 'Вода для кварталов вдали от реки', name: 'Колодец', key: 'x', cost: { stone: 10 }, R: 4, need: 'Вода для жилых районов в радиусе 4' },
  city: { know: 100, cat: 'home', why: 'Новый склад и свои границы вдали от столицы', name: 'Новый город', key: 'p', cost: { wood: 120, stone: 60, food: 60 }, need: 'Свой склад и свои границы. Не ближе 12 клеток к другому городу' },
  admin: { know: 150, cat: 'home', why: 'Снимает содержание с города', name: 'Администрация', key: 'z', cost: { wood: 40, stone: 80 }, need: 'Одна на город: снимает с него содержание' },
  settle: { cat: 'home', why: 'Дёшево и быстро: 10 жителей. Им нужны еда и вода', name: 'Поселение', key: 'b', cost: { wood: 10 }, build: 8, need: 'Хижины на 10 жителей. Рядом нужна вода' },
  res: { cat: 'home', why: 'Жильё: без него население не растёт', name: 'Жилой район', key: 'e', dist: true, cost: { wood: 30 }, need: 'Квартал 3×3: дома для людей' },
  agri: { know: 20, cat: 'food', why: 'Поля 3×3: много еды, до 12 работников', name: 'Аграрный район', key: 't', dist: true, cost: { wood: 30 }, res: 'fert', out: 'food', rate: 7, maxW: [4, 8, 12], need: 'Квартал полей на плодородной земле' },
  craft: { know: 80, cat: 'metal', why: 'Квартал мастерских: инструменты; соседям шумно', name: 'Ремесленный район', key: 'y', dist: true, cost: { wood: 50, stone: 10 }, out: 'tools', rate: 2, maxW: [3, 6, 9], need: 'Мастерские: инструменты из дерева и меди' },
  market: { know: 30, cat: 'home', why: 'Товары доходят до домов, +8 к настроению', name: 'Торговый район', key: 'u', dist: true, cost: { wood: 50, clay: 20 }, maxW: [2, 4, 6], need: 'Рынок: жилым рядом лучше. Сделки — в следующих вехах' },
  temple: { cat: 'know', why: 'Главный источник знаний и +15 к настроению вокруг', name: 'Храмовый район', key: 'i', dist: true, cost: { wood: 20, stone: 60 }, out: 'knowledge', rate: 3, maxW: [2, 4, 6], need: 'Писцы дают знания, жилым рядом лучше' },
  military: { know: 50, cat: 'army', why: 'Набор войск', name: 'Военный район', key: 'o', dist: true, cost: { wood: 60, stone: 20 }, maxW: [2, 4, 6], need: 'Казармы: жилым рядом чуть хуже' },
  pasture: { know: 20, cat: 'food', why: 'Скот → бойня → мясо', name: 'Пастбище', cost: { wood: 25 }, res: 'fert', out: 'livestock', R: 1, rate: 3, maxW: 4, minFert: 0.15, need: 'Скот на лугу: хватает и бедной земли' },
  sheep: { know: 80, cat: 'goods', why: 'Шерсть → ткань → одежда', name: 'Овчарня', cost: { wood: 25 }, res: 'fert', out: 'wool', R: 1, rate: 3, maxW: 4, minFert: 0.1, need: 'Овцы дают шерсть, им хватает и холмов' },
  vineyard: { know: 120, cat: 'food', why: 'Виноград для вина', name: 'Виноградник', cost: { wood: 30 }, res: 'fert', out: 'grapes', R: 1, rate: 3, maxW: 4, minFert: 0.35, need: 'Нужна плодородная земля' },
  mill: { know: 25, cat: 'food', why: 'Зерно → мука, шаг к хлебу', name: 'Мельница', cost: { wood: 40, stone: 10 }, recipe: { in: { food: 1.5 }, out: { flour: 1 } }, rate: 4, maxW: 3, need: 'Зерно → мука' },
  bakery: { know: 35, cat: 'food', why: 'Хлеб: +4 к настроению и сытнее простой еды', name: 'Пекарня', cost: { wood: 30, clay: 10 }, recipe: { in: { flour: 0.8, wood: 0.2 }, out: { bread: 1 } }, rate: 4, maxW: 3, need: 'Мука и дрова → хлеб' },
  butcher: { know: 35, cat: 'food', why: 'Мясо: +4 к настроению, знати обязательно; кожа на одежду', name: 'Бойня', cost: { wood: 30 }, recipe: { in: { livestock: 1 }, out: { meat: 2, leather: 0.5 } }, rate: 2, maxW: 3, need: 'Скот → мясо и кожа' },
  winery: { know: 120, cat: 'food', why: 'Вино нужно знати, без него она недовольна', name: 'Винодельня', cost: { wood: 30, stone: 20 }, recipe: { in: { grapes: 1.5, pottery: 0.2 }, out: { wine: 1 } }, rate: 2, maxW: 3, need: 'Виноград и амфоры → вино' },
  weaver: { know: 80, cat: 'goods', why: 'Ткань для портного', name: 'Ткацкая', cost: { wood: 30 }, recipe: { in: { wool: 1 }, out: { cloth: 1 } }, rate: 2, maxW: 3, need: 'Шерсть → ткань' },
  tailor: { know: 120, cat: 'goods', why: 'Одежда: +3 к настроению', name: 'Портной', cost: { wood: 30, clay: 10 }, recipe: { in: { cloth: 1, leather: 0.5 }, out: { clothes: 1 } }, rate: 1.5, maxW: 3, need: 'Ткань и кожа → одежда' },
  sawmill: { know: 35, cat: 'build', why: 'Доски для мебели и оружия', name: 'Пилорама', cost: { wood: 30, stone: 10 }, recipe: { in: { wood: 1.5 }, out: { planks: 1 } }, rate: 4, maxW: 3, need: 'Дерево → доски' },
  carpenter: { know: 80, cat: 'goods', why: 'Мебель нужна знати и мастерам', name: 'Столярная', cost: { wood: 40 }, recipe: { in: { planks: 2 }, out: { furniture: 1 } }, rate: 1.5, maxW: 3, need: 'Доски → мебель' },
  potter: { know: 35, cat: 'goods', why: 'Посуда: +3 к настроению, еда портится вдвое меньше', name: 'Гончарная', cost: { wood: 20, clay: 10 }, recipe: { in: { clay: 1, wood: 0.3 }, out: { pottery: 1 } }, rate: 3, maxW: 3, need: 'Глина и дрова → посуда и амфоры' },
  smithy: { know: 50, cat: 'metal', why: 'Инструменты: вся добыча +25%', name: 'Кузница', cost: { wood: 30, stone: 30 }, recipe: { in: { copper: 0.5, wood: 0.5 }, out: { tools: 1 } }, rate: 2, maxW: 3, need: 'Медь и дрова → инструменты' },
  jeweler: { know: 160, cat: 'metal', why: 'Украшения нужны знати', name: 'Ювелир', cost: { wood: 20, stone: 40 }, recipe: { in: { gold: 0.2, copper: 0.2 }, out: { jewelry: 1 } }, rate: 1, maxW: 2, need: 'Золото и медь → украшения' },
  armory: { know: 160, cat: 'metal', why: 'Оружие для мечников и гоплитов', name: 'Оружейная', cost: { wood: 40, stone: 30 }, recipe: { in: { copper: 1, planks: 0.5 }, out: { weapons: 1 } }, rate: 1, maxW: 3, need: 'Медь и доски → оружие (армия в В7)' },
  school: { cat: 'know', why: 'Ещё знания (после «Школ»)', name: 'Школа', cost: { wood: 60, stone: 40, clay: 20 }, out: 'knowledge', res: 'school', rate: 4, maxW: 4, tech: 'schools', need: 'Учителя дают знания' },
  wonder: { cat: 'know', why: 'Одно на нацию: +10 к настроению страны', name: 'Чудо света', cost: { wood: 200, stone: 300, gold: 20 }, minEra: 1, need: 'Одно на нацию: +10 к настроению всей страны' },
  outpost: { know: 50, cat: 'home', why: 'Расширяет границы на 6 клеток', name: 'Застава', key: '0', cost: { wood: 60, stone: 40 }, R: 6, need: 'Расширяет границы и служит складом' } };
const UP = { res: [{ wood: 30, clay: 10 }, { stone: 30, clay: 25 }], agri: [{ wood: 40 }, { wood: 60, stone: 20 }], craft: [{ wood: 40, stone: 20 }, { stone: 50, clay: 30 }],
  market: [{ wood: 40, clay: 30 }, { stone: 40, clay: 40 }], temple: [{ stone: 60 }, { stone: 100, clay: 30 }], military: [{ wood: 50, stone: 30 }, { stone: 80 }] };
const HOUSING = [0, 15, 30, 50], LVL = ['', 'Деревня', 'Квартал', 'Плотная застройка'];
const DISTRICTS = ['res', 'agri', 'craft', 'market', 'temple', 'military'];
const GOODS = [['flour', 'Мука', 'food'], ['bread', 'Хлеб', 'food'], ['livestock', 'Скот', 'food'], ['meat', 'Мясо', 'food'], ['grapes', 'Виноград', 'food'], ['wine', 'Вино', 'food'],
  ['wool', 'Шерсть', 'cloth'], ['cloth', 'Ткань', 'cloth'], ['leather', 'Кожа', 'cloth'], ['clothes', 'Одежда', 'cloth'],
  ['planks', 'Доски', 'home'], ['furniture', 'Мебель', 'home'], ['pottery', 'Посуда и амфоры', 'home'], ['tools', 'Инструменты', 'metal'], ['jewelry', 'Украшения', 'metal'], ['weapons', 'Оружие', 'metal']];
const GNAME = Object.fromEntries(GOODS.map(([k, n]) => [k, n])), GROUP_NAME = { food: 'Стол', cloth: 'Ткани и одежда', home: 'Дом', metal: 'Металл' };
// спрос классов: единиц в минуту на человека
const DEMAND = { peasants: { bread: 0.1, meat: 0.06, pottery: 0.01, clothes: 0.006 }, crafts: { bread: 0.1, meat: 0.08, pottery: 0.015, clothes: 0.01, furniture: 0.006, tools: 0.01 }, nobles: { bread: 0.1, meat: 0.1, wine: 0.04, clothes: 0.02, furniture: 0.02, jewelry: 0.01 } };
const CLASS_NAME = { peasants: 'Крестьяне', crafts: 'Ремесленники', nobles: 'Знать' };
const FINITE = { stone: 1, copper: 1, gold: 1 }, RENEW = { wood: 1, game: 1, fish: 1, berries: 1 };
const RES_LABEL = { wood: 'Лес', stone: 'Камень', clay: 'Глина', copper: 'Медная руда', gold: 'Золото', game: 'Дичь', fish: 'Рыба', berries: 'Ягоды', fert: 'Плодородие' };

export { ihash, fbm, clamp, lerp, sstep, bump, dist, distSeg, N, HALF, DT, RICH, GAMECAP, RES, RES_NAME, STARTS, MT_C, SMALL_HILL, MED_HILL, GOLD_VEINS, RIVER, BUILD, UP, HOUSING, LVL, DISTRICTS, GOODS, GNAME, GROUP_NAME, DEMAND, CLASS_NAME, FINITE, RENEW, RES_LABEL };
