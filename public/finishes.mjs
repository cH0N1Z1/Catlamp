// 名称、主色、配色和纹理。存档只用英文编号，改显示名不影响旧房间。
export const walls = {
  original: ['原配墙纸'],
  mint: ['薄荷竖纹','#c7e4ce','#b2d8c9','stripes'],
  peach: ['桃粉圆点','#ffd6c6','#f4beac','dots'],
  sky: ['星空蓝','#8496c2','#788cb7','stars'],
  butter: ['奶油花朵','#fff0ca','#fae0aa','sun-dots'],
  oak: ['白桦护墙板','#e7d2b9','#dfc5aa','panels'],
};
export const floors = {
  original:['原配地板'],
  pale:['浅枫木','#f2dcbd','#fff0dc','#dbbc9d'],
  dark:['胡桃木','#875341','#ac7353','#633f32'],
  honey:['蜂蜜橡木','#e9ad69','#ffcd8e','#ca8652'],
  sage:['青瓷格砖','#bcd8c9','#e4efde','#97b9aa','tile'],
  rose:['桃奶格砖','#edb6a9','#fff0da','#d9978b','tile'],
};
export function finish(value) {
  const valid=(obj,id)=>typeof id==='string' && Object.hasOwn(obj,id) ? id : 'original';
  return {wall:valid(walls,value?.wall),floor:valid(floors,value?.floor)};
}
