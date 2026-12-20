/**
 * 每日名句库（本机定制 0.4.21；0.4.115 扩到 5000 句）
 *
 * 每条：[英文原句, 中文翻译, 作者/出处, 主题标签]
 * 原有 111 句为公版名言与常见谚语（中文人工自译）；0.4.115 新增 4889 句来自公开英文名言
 * 数据集（见 quotes-extra.ts，中文为机器翻译，仅供参考）。
 * 不联网：按「年内第几天」轮换取一句，同一天永远同一句，跨年循环。
 */
export type Quote = {
  /** 稳定 id（英文句子哈希，用于收藏去重） */
  id: string
  en: string
  zh: string
  by: string
  tag: string
}

import { EXTRA_RAW } from './quotes-extra'

const RAW: [string, string, string, string][] = [
  ['What a child doesn\u2019t receive he can seldom later give.', '一个孩子未曾得到的东西，他以后很少能给予他人。', 'P. D. 詹姆斯', '成长'],
  ['Glory built on selfish principles is shame and guilt.', '建立在自私原则上的荣耀，是耻辱与罪过。', '威廉·柯珀', '品格'],
  ['The unexamined life is not worth living.', '未经省察的人生不值得过。', '苏格拉底', '哲思'],
  ['I think, therefore I am.', '我思故我在。', '笛卡尔', '哲思'],
  ['Man is condemned to be free.', '人是被判定为自由的。', '萨特', '自由'],
  ['We are what we repeatedly do. Excellence, then, is not an act, but a habit.', '我们重复做的事造就了我们。因此卓越不是行为，而是习惯。', '威尔·杜兰特（述亚里士多德）', '习惯'],
  ['Knowing yourself is the beginning of all wisdom.', '认识自己是一切智慧的开端。', '亚里士多德', '智慧'],
  ['The only true wisdom is in knowing you know nothing.', '唯一真正的智慧，是知道自己一无所知。', '苏格拉底', '智慧'],
  ['Happiness depends upon ourselves.', '幸福取决于我们自己。', '亚里士多德', '幸福'],
  ['The journey of a thousand miles begins with a single step.', '千里之行，始于足下。', '老子', '行动'],
  ['A journey of a thousand miles begins with a single step.', '千里之行，始于足下。', '老子', '行动'],
  ['To see a world in a grain of sand, and a heaven in a wild flower.', '一沙一世界，一花一天堂。', '威廉·布莱克', '诗意'],
  ['No man is an island, entire of itself.', '没有人是一座孤岛，可以自全。', '约翰·多恩', '人际'],
  ['All the world\u2019s a stage, and all the men and women merely players.', '世界是一个舞台，所有的男男女女不过是演员。', '莎士比亚', '人生'],
  ['To be, or not to be, that is the question.', '生存还是毁灭，这是一个问题。', '莎士比亚', '人生'],
  ['Brevity is the soul of wit.', '简洁是智慧的灵魂。', '莎士比亚', '表达'],
  ['Nothing will come of nothing.', '无中不能生有。', '莎士比亚', '因果'],
  ['The course of true love never did run smooth.', '真爱之路从无坦途。', '莎士比亚', '爱'],
  ['What\u2019s done is done.', '木已成舟，覆水难收。', '莎士比亚', '抉择'],
  ['There is nothing either good or bad, but thinking makes it so.', '世上本无好坏，思想使然。', '莎士比亚', '心态'],
  ['Cowards die many times before their deaths.', '懦夫在死前已经死过许多次。', '莎士比亚', '勇气'],
  ['The fault, dear Brutus, is not in our stars, but in ourselves.', '错不在星辰，而在我们自己。', '莎士比亚', '自省'],
  ['If winter comes, can spring be far behind?', '冬天来了，春天还会远吗？', '雪莱', '希望'],
  ['The best way out is always through.', '最好的出路永远是穿过它。', '罗伯特·弗罗斯特', '坚持'],
  ['Two roads diverged in a wood, and I—I took the one less traveled by.', '林中两路分岔，我选择了人迹更少的那一条。', '罗伯特·弗罗斯特', '选择'],
  ['In three words I can sum up everything I\u2019ve learned about life: it goes on.', '关于人生我学到的一切，可以用三个字概括：它继续。', '罗伯特·弗罗斯特', '人生'],
  ['Hope is the thing with feathers that perches in the soul.', '希望是长着羽毛的东西，栖息在灵魂里。', '艾米莉·狄金森', '希望'],
  ['Forever is composed of nows.', '永恒是由无数个现在组成的。', '艾米莉·狄金森', '当下'],
  ['Do not go gentle into that good night.', '不要温和地走进那个良夜。', '狄兰·托马斯', '勇气'],
  ['I wandered lonely as a cloud.', '我孤独地漫游，像一朵云。', '华兹华斯', '自然'],
  ['Nature never did betray the heart that loved her.', '大自然从不背叛爱她的心。', '华兹华斯', '自然'],
  ['Beauty is truth, truth beauty.', '美即是真，真即是美。', '济慈', '美'],
  ['A thing of beauty is a joy for ever.', '美的事物是永恒的喜悦。', '济慈', '美'],
  ['To strive, to seek, to find, and not to yield.', '去奋斗，去探索，去发现，永不屈服。', '丁尼生', '奋斗'],
  ['Knowledge is power.', '知识就是力量。', '弗朗西斯·培根', '学习'],
  ['Reading makes a full man; conference a ready man; and writing an exact man.', '读书使人充实，讨论使人机敏，写作使人严谨。', '弗朗西斯·培根', '学习'],
  ['Some books are to be tasted, others to be swallowed, and some few to be chewed and digested.', '有些书只需浅尝，有些可以吞食，少数则须咀嚼消化。', '弗朗西斯·培根', '阅读'],
  ['To read without reflecting is like eating without digesting.', '读书不加思考，犹如进食不加消化。', '埃德蒙·伯克', '阅读'],
  ['Early to bed and early to rise makes a man healthy, wealthy and wise.', '早睡早起使人健康、富有、明智。', '本杰明·富兰克林', '习惯'],
  ['An investment in knowledge pays the best interest.', '对知识的投资，收益最佳。', '本杰明·富兰克林', '学习'],
  ['Well done is better than well said.', '做得好胜过说得好。', '本杰明·富兰克林', '行动'],
  ['By failing to prepare, you are preparing to fail.', '不准备，就是在准备失败。', '本杰明·富兰克林', '准备'],
  ['Lost time is never found again.', '失去的时间永远找不回来。', '本杰明·富兰克林', '时间'],
  ['Genius is one percent inspiration and ninety-nine percent perspiration.', '天才是百分之一的灵感加百分之九十九的汗水。', '托马斯·爱迪生', '努力'],
  ['I have not failed. I\u2019ve just found 10,000 ways that won\u2019t work.', '我没有失败，只是找到了一万种行不通的方法。', '托马斯·爱迪生', '失败'],
  ['The three great essentials to achieve anything worthwhile are: hard work, stick-to-itiveness, and common sense.', '成就任何有价值之事的三要素：努力、坚持、常识。', '托马斯·爱迪生', '坚持'],
  ['Imagination is more important than knowledge.', '想象力比知识更重要。', '阿尔伯特·爱因斯坦', '想象'],
  ['Life is like riding a bicycle. To keep your balance you must keep moving.', '生活就像骑自行车，要保持平衡就得不断前进。', '阿尔伯特·爱因斯坦', '人生'],
  ['A person who never made a mistake never tried anything new.', '从未犯错的人，也从未尝试过新事物。', '阿尔伯特·爱因斯坦', '尝试'],
  ['Learn from yesterday, live for today, hope for tomorrow.', '以昨天为鉴，为今天而活，对明天怀有希望。', '阿尔伯特·爱因斯坦', '人生'],
  ['Education is the most powerful weapon which you can use to change the world.', '教育是你用来改变世界的最强大武器。', '纳尔逊·曼德拉', '教育'],
  ['It always seems impossible until it\u2019s done.', '在未完成之前，一切看起来都难以实现。', '纳尔逊·曼德拉', '坚持'],
  ['The greatest glory in living lies not in never falling, but in rising every time we fall.', '生命中最大的荣耀不在于从不跌倒，而在于每次跌倒后都能站起来。', '纳尔逊·曼德拉', '勇气'],
  ['In the middle of difficulty lies opportunity.', '困难之中蕴含机会。', '阿尔伯特·爱因斯坦', '机遇'],
  ['Success is not final, failure is not fatal: it is the courage to continue that counts.', '成功不是终点，失败也非末日，重要的是继续前行的勇气。', '温斯顿·丘吉尔', '坚持'],
  ['We make a living by what we get, but we make a life by what we give.', '我们靠所获谋生，却靠所予成就人生。', '温斯顿·丘吉尔', '给予'],
  ['Never, never, never give up.', '永远、永远、永远不要放弃。', '温斯顿·丘吉尔', '坚持'],
  ['If you are going through hell, keep going.', '如果你正穿越地狱，那就继续走。', '温斯顿·丘吉尔', '坚持'],
  ['To improve is to change; to be perfect is to change often.', '进步就是改变，完美就是不断改变。', '温斯顿·丘吉尔', '改变'],
  ['A room without books is like a body without a soul.', '没有书的房间，就像没有灵魂的身体。', '西塞罗', '阅读'],
  ['While there\u2019s life, there\u2019s hope.', '一息尚存，希望不灭。', '西塞罗', '希望'],
  ['If you wish to be a writer, write.', '如果你想成为作家，那就动笔写。', '爱比克泰德', '行动'],
  ['First say to yourself what you would be; and then do what you have to do.', '先告诉自己你想成为什么样的人，然后去做你必须做的事。', '爱比克泰德', '行动'],
  ['No man is free who is not master of himself.', '不能主宰自己的人，不是自由的人。', '爱比克泰德', '自律'],
  ['We suffer more often in imagination than in reality.', '我们在想象中受苦，远比在现实中多。', '塞内加', '心态'],
  ['Luck is what happens when preparation meets opportunity.', '幸运是准备遇上机会时的产物。', '塞内加', '机遇'],
  ['As long as you live, keep learning how to live.', '只要活着，就要不断学习如何生活。', '塞内加', '生活'],
  ['Waste no more time arguing what a good man should be. Be one.', '别再花时间争论好人该是什么样，去做一个好人。', '马可·奥勒留', '品格'],
  ['You have power over your mind — not outside events. Realize this, and you will find strength.', '你能掌控的是自己的心，而非外界之事。明白这点，你就会获得力量。', '马可·奥勒留', '心态'],
  ['The happiness of your life depends upon the quality of your thoughts.', '人生的幸福取决于你思想的质量。', '马可·奥勒留', '幸福'],
  ['Confine yourself to the present.', '把自己安住在当下。', '马可·奥勒留', '当下'],
  ['Very little is needed to make a happy life; it is all within yourself, in your way of thinking.', '幸福生活所需甚少，一切都在你自己，在你的思维方式里。', '马可·奥勒留', '幸福'],
  ['It is not death that a man should fear, but he should fear never beginning to live.', '人该怕的不是死亡，而是从未开始真正生活。', '马可·奥勒留', '人生'],
  ['Whatever the mind can conceive and believe, it can achieve.', '心之所想、信之所在，皆可达成。', '拿破仑·希尔', '信念'],
  ['The mind is everything. What you think you become.', '心即一切，你所思即成你所是。', '佛陀', '心态'],
  ['Peace comes from within. Do not seek it without.', '宁静来自内心，不要向外寻求。', '佛陀', '宁静'],
  ['However many holy words you read, however many you speak, what good will they do you if you do not act upon them?', '读多少圣言、说多少妙语，若不实行，又有何益？', '佛陀', '行动'],
  ['The best time to plant a tree was 20 years ago. The second best time is now.', '种一棵树最好的时间是二十年前，其次是现在。', '中国谚语', '行动'],
  ['Do not wait to strike till the iron is hot; but make it hot by striking.', '不要等铁热了再打，要靠敲打让它变热。', '威廉·巴特勒·叶芝', '行动'],
  ['Education is not the filling of a pail, but the lighting of a fire.', '教育不是灌满一桶水，而是点燃一把火。', '叶芝（述普鲁塔克）', '教育'],
  ['Think like a wise man but communicate in the language of the people.', '像智者一样思考，用大众的语言表达。', '叶芝', '表达'],
  ['Talent wins games, but teamwork and intelligence win championships.', '天赋赢下比赛，团队与智慧赢下冠军。', '迈克尔·乔丹', '团队'],
  ['I\u2019ve missed more than 9,000 shots in my career. I\u2019ve lost almost 300 games. I\u2019ve failed over and over and over again in my life. And that is why I succeed.', '我生涯投失过九千多球，输过近三百场，一次又一次失败——这正是我成功的原因。', '迈克尔·乔丹', '失败'],
  ['If you want to lift yourself up, lift up someone else.', '想要提升自己，先去托举别人。', '布克·华盛顿', '给予'],
  ['Excellence is not a gift, but a skill that takes practice.', '卓越不是天赋，而是需要练习的技能。', '柏拉图（述）', '练习'],
  ['The beginning is the most important part of the work.', '开端是工作中最重要的部分。', '柏拉图', '开始'],
  ['Courage is knowing what not to fear.', '勇气就是知道什么不必畏惧。', '柏拉图', '勇气'],
  ['The only way to do great work is to love what you do.', '做出伟大工作的唯一方法，是热爱你所做的事。', '史蒂夫·乔布斯', '热爱'],
  ['Stay hungry, stay foolish.', '求知若饥，虚心若愚。', '史蒂夫·乔布斯', '学习'],
  ['Simplicity is the ultimate sophistication.', '简约是终极的精致。', '列奥纳多·达·芬奇', '简约'],
  ['Learning never exhausts the mind.', '学习永远不会使头脑疲倦。', '列奥纳多·达·芬奇', '学习'],
  ['Iron rusts from disuse; water loses its purity from stagnation.', '铁因不用而生锈，水因停滞而失其清。', '列奥纳多·达·芬奇', '行动'],
  ['Art is never finished, only abandoned.', '艺术从未完成，只是被放弃。', '列奥纳多·达·芬奇', '坚持'],
  ['Life is not about waiting for the storm to pass, it\u2019s about learning to dance in the rain.', '生活不是等风暴过去，而是学会在雨中起舞。', '维维安·格林', '心态'],
  ['The future belongs to those who believe in the beauty of their dreams.', '未来属于那些相信梦想之美的人。', '埃莉诺·罗斯福', '梦想'],
  ['No one can make you feel inferior without your consent.', '没有你的同意，没人能让你自觉卑微。', '埃莉诺·罗斯福', '自尊'],
  ['Do what you can, with what you have, where you are.', '用你所有的，在你在的地方，做你能做的。', '西奥多·罗斯福', '行动'],
  ['Believe you can and you\u2019re halfway there.', '相信自己能做到，你就已成功了一半。', '西奥多·罗斯福', '信念'],
  ['Comparison is the thief of joy.', '比较是偷走快乐的小偷。', '西奥多·罗斯福', '心态'],
  ['The only thing we have to fear is fear itself.', '我们唯一需要恐惧的，是恐惧本身。', '富兰克林·罗斯福', '勇气'],
  ['You must be the change you wish to see in the world.', '你必须成为你希望在世界上看到的改变。', '甘地', '改变'],
  ['An eye for an eye only ends up making the whole world blind.', '以眼还眼，最终只会让全世界都瞎掉。', '甘地', '宽容'],
  ['Strength does not come from physical capacity. It comes from an indomitable will.', '力量不来自体力，而来自不屈的意志。', '甘地', '意志'],
  ['Live as if you were to die tomorrow. Learn as if you were to live forever.', '把每天当作最后一天来活，把学习当作永生来对待。', '甘地', '学习'],
  ['Happiness is when what you think, what you say, and what you do are in harmony.', '幸福就是所思、所言、所为三者和谐一致。', '甘地', '幸福'],
  ['Darkness cannot drive out darkness; only light can do that.', '黑暗不能驱走黑暗，只有光可以。', '马丁·路德·金', '希望'],
  ['The time is always right to do what is right.', '做正确的事，永远是好时机。', '马丁·路德·金', '品格'],
  ['Faith is taking the first step even when you don\u2019t see the whole staircase.', '信念就是看不见整段楼梯，也愿意迈出第一步。', '马丁·路德·金', '信念'],
  ['Injustice anywhere is a threat to justice everywhere.', '任何地方的不公，都是对所有地方正义的威胁。', '马丁·路德·金', '正义'],
  ['What we\u2019ve learned is that change does not roll in on the wheels of inevitability.', '我们学到的是：改变不会随着必然性的车轮自动到来。', '马丁·路德·金', '改变'],
  ['The function of education is to teach one to think intensively and to think critically.', '教育的作用，是教人深入思考并批判性思考。', '马丁·路德·金', '教育'],
]

// 0.4.115：把扩充的 4889 句接在后面（共 5000 句；原有 111 句的 id 不变，收藏不受影响）
RAW.push(...EXTRA_RAW)

function hash(s: string) {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0
  return h.toString(36)
}

export const QUOTES: Quote[] = RAW.map(([en, zh, by, tag]) => ({ id: hash(en), en, zh, by, tag }))
  // 按 id 哈希排序：让相邻日期的名句来自不同作者（否则会连着几天都是同一个人）
  .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))

/** 年内第几天（1-366） */
function dayOfYear(d: Date) {
  const start = new Date(d.getFullYear(), 0, 1)
  return Math.floor((d.getTime() - start.getTime()) / 86400000) + 1
}

/** 取某天的名句（同一天固定；按年循环） */
export function quoteOfDay(date: Date = new Date()): Quote {
  const idx = (dayOfYear(date) - 1) % QUOTES.length
  return QUOTES[idx]
}

/** 取偏移 n 天的名句（n=0 今天，-1 昨天…） */
export function quoteOffset(n: number, from: Date = new Date()): Quote {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + n)
  return quoteOfDay(d)
}

/** "2026-11-11" → 显示用的日期小标签 */
export function quoteDateLabel(date: Date = new Date()) {
  const m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  return { day: String(date.getDate()).padStart(2, '0'), mon: m[date.getMonth()] }
}
