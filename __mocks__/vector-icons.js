// Jest mock for react-native-vector-icons (渲染为简单 Text)
const React = require('react');
const { Text } = require('react-native');

module.exports = function MockIcon(props) {
  return React.createElement(Text, props, props.name || '');
};
