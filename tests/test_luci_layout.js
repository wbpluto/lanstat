'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const source = fs.readFileSync('openwrt/www/luci-static/resources/view/lanstat.js', 'utf8');

function render(protocol = 'http:', resizeObserver = true) {
	const elements = [];
	const frames = [];
	const listeners = new Map();
	const document = { body: {}, header: {}, querySelector() { return this.header; } };
	let observer;
	const window = {
		location: { hostname: '192.168.2.1', protocol },
		innerHeight: 800,
		requestAnimationFrame(callback) { frames.push(callback); },
		addEventListener(event, callback) { listeners.set(event, callback); },
		removeEventListener(event, callback) {
			if (listeners.get(event) === callback)
				listeners.delete(event);
		}
	};
	if (resizeObserver) {
		window.ResizeObserver = class {
			constructor(callback) { this.callback = callback; this.targets = []; observer = this; }
			observe(target) { this.targets.push(target); }
			disconnect() { this.targets = []; }
		};
	}
	function element(tag, attributes, children) {
		const node = {
			tag, attributes, children, style: {}, isConnected: true, top: 0,
			getBoundingClientRect() { return { top: this.top }; }
		};
		elements.push(node);
		return node;
	}
	const createView = new Function('view', 'uci', 'window', 'document', 'E', '_', source);
	const view = createView({ extend: value => value }, { get: () => null },
		window, document, element, text => text);
	view.render();
	frames.forEach(callback => callback());
	return { elements, window, document, listeners, observer };
}

const page = render();
const iframe = page.elements.find(element => element.tag === 'iframe');
const css = page.elements.find(element => element.tag === 'style').children;
assert.equal(iframe.style.height, '800px');
assert.deepEqual(page.observer.targets, [page.document.body, page.document.header]);
assert.match(css, /overflow: hidden !important/);
assert.match(css, /footer \{ display: none !important/);
const maincontent = css.match(/#maincontent \{([^}]+)\}/)[1];
assert.match(maincontent, /padding: 0 !important/);
assert.doesNotMatch(maincontent, /(?:margin|width)\s*:/);
for (const rule of css.split('\n'))
	assert.ok(rule.startsWith('body[data-page="admin-status-lanstat"]'));

iframe.top = 59;
page.listeners.get('resize')();
assert.equal(iframe.style.height, '741px');
page.window.innerHeight = 320;
page.listeners.get('resize')();
assert.equal(iframe.style.height, '261px');
iframe.top = 83.5;
page.observer.callback();
assert.equal(iframe.style.height, '236px');
iframe.top = 400;
page.observer.callback();
assert.equal(iframe.style.height, '0px');
iframe.top = 59;
page.observer.callback();
assert.equal(iframe.style.height, '261px');
iframe.isConnected = false;
page.observer.callback();
assert.equal(page.listeners.size, 0);
assert.equal(page.observer.targets.length, 0);

const fallback = render('http:', false);
assert.equal(fallback.elements.find(element => element.tag === 'iframe').style.height, '800px');
const secure = render('https:');
assert.ok(!secure.elements.some(element => element.tag === 'iframe' || element.tag === 'style'));
assert.equal(secure.listeners.size, 0);
assert.equal(secure.elements.find(element => element.tag === 'a').attributes.href,
	'http://192.168.2.1:6670/');
console.log('LuCI layout regression tests passed');
