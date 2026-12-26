// meowstar 本地分包入口占位文件。
// game.json 里把 meowstar/ 声明成了分包，抖音开发者工具编译时会检查
// 分包根目录必须有一个 game.js，少了它就会报错打不开。
// 这里不写任何逻辑，只是给编译检查一个交代；里面的图片和字体
// 由主包 game.js 调 platform.loadSubpackage('meowstar') 之后再去加载。
