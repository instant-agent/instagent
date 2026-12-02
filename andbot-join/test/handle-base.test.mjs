// A name as the start of a handle (11-03): Chinese by the pinyin library, never p-xxxxxx for a Chinese name.
import test from 'node:test';
import assert from 'node:assert/strict';
import { handleBase } from '../handle-base.js';

test('the names that got p-xxxxxx or a wrong handle in the 100-arrival run', () => {
  const want = { 钟立诚: 'zhonglicheng', 雷一鸣: 'leiyiming', 于博文: 'yubowen', 魏子轩: 'weizixuan', 宋家豪: 'songjiahao', 蒋雨涵: 'jiangyuhan',
    秦思雨: 'qinsiyu', 龙一帆: 'longyifan', 尤婷: 'youting', 田昊然: 'tianhaoran', 樊思齐: 'fansiqi', 贺天: 'hetian', 方知远: 'fangzhiyuan' };
  for (const [name, h] of Object.entries(want)) assert.equal(handleBase(name), h, name);
});

test('surnames read as surnames, ü as v, compound surnames whole', () => {
  assert.equal(handleBase('单雄信'), 'shanxiongxin');
  assert.equal(handleBase('曾国藩'), 'zengguofan');
  assert.equal(handleBase('解晓东'), 'xiexiaodong');
  assert.equal(handleBase('吕天佑'), 'lvtianyou');
  assert.equal(handleBase('欧阳娜娜'), 'ouyangnana');
});

test('mixed and Latin names; what it cannot write is left to the model', () => {
  assert.equal(handleBase('王 Alex'), 'wangalex');
  assert.equal(handleBase('陈🎉'), 'chen');
  assert.equal(handleBase('José Núñez'), 'josenunez');
  // no hyphen in a handle we make (11-05, the user)
  assert.equal(handleBase('Mingke Luo'), 'mingkeluo');
  assert.equal(handleBase('欧阳娜娜诸葛亮亮亮亮亮亮').length, 20);
  for (const name of ['吴', 'Li', '김민수', '', null]) assert.equal(handleBase(name), '', String(name));
});
