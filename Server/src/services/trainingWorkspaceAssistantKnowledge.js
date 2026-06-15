const { javascriptPack } = require('./assistantKnowledge/javascriptPack');
const { flutterDartPack } = require('./assistantKnowledge/flutterDartPack');
const { backendPack } = require('./assistantKnowledge/backendPack');
const { apiNodePack } = require('./assistantKnowledge/apiNodePack');

const codingKnowledge = [
  ...flutterDartPack,
  ...javascriptPack,
  ...apiNodePack,
  ...backendPack,
];

module.exports = {
  codingKnowledge,
};
