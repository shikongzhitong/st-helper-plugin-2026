/** Tiny DOM subset for exercising the settings panel in Node without browser dependencies. */
class FakeClassList {
  constructor(element) { this.element = element; }
  _parts() { return this.element.className.split(/\s+/).filter(Boolean); }
  add(...names) {
    const set = new Set(this._parts());
    for (const name of names) set.add(name);
    this.element.className = [...set].join(' ');
  }
  remove(...names) {
    const removed = new Set(names);
    this.element.className = this._parts().filter((name) => !removed.has(name)).join(' ');
  }
  contains(name) { return this._parts().includes(name); }
}

class FakeText {
  constructor(text) {
    this.nodeType = 3;
    this.textContent = String(text);
    this.parentElement = null;
  }
}

class FakeElement {
  constructor(document, tagName) {
    this.ownerDocument = document;
    this.nodeType = 1;
    this.tagName = String(tagName).toUpperCase();
    this.children = [];
    this.parentElement = null;
    this.attributes = new Map();
    this.listeners = new Map();
    this.className = '';
    this.id = '';
    this.value = '';
    this.dataset = {};
    this.classList = new FakeClassList(this);
    this._text = '';
  }
  set textContent(value) {
    this.children = [];
    this._text = String(value ?? '');
  }
  get textContent() {
    if (this.children.length === 0) return this._text;
    return this.children.map((child) => child.textContent).join('');
  }
  setAttribute(name, value) {
    const text = String(value);
    this.attributes.set(name, text);
    if (name === 'id') this.id = text;
    else if (name === 'class') this.className = text;
    else if (name === 'value') this.value = text;
  }
  getAttribute(name) { return this.attributes.has(name) ? this.attributes.get(name) : null; }
  removeAttribute(name) {
    this.attributes.delete(name);
    if (name === 'id') this.id = '';
    if (name === 'class') this.className = '';
  }
  hasAttribute(name) { return this.attributes.has(name); }
  append(...nodes) {
    for (const node of nodes) {
      const child = typeof node === 'string' ? this.ownerDocument.createTextNode(node) : node;
      if (child.parentElement) {
        const index = child.parentElement.children.indexOf(child);
        if (index >= 0) child.parentElement.children.splice(index, 1);
      }
      child.parentElement = this;
      this.children.push(child);
    }
  }
  remove() {
    if (!this.parentElement) return;
    const index = this.parentElement.children.indexOf(this);
    if (index >= 0) this.parentElement.children.splice(index, 1);
    this.parentElement = null;
  }
  addEventListener(type, handler) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(handler);
  }
  dispatchEvent(event) {
    Object.defineProperty(event, 'target', { configurable: true, value: this });
    Object.defineProperty(event, 'currentTarget', { configurable: true, value: this });
    for (const handler of [...(this.listeners.get(event.type) || [])]) handler.call(this, event);
    return true;
  }
  click() { return this.dispatchEvent(new Event('click', { bubbles: true })); }
  _matches(selector) {
    const value = selector.trim();
    if (value.startsWith('#')) return this.id === value.slice(1);
    if (value.startsWith('.')) return this.classList.contains(value.slice(1));
    const attribute = /^\[([\w-]+)(?:="([^"]*)")?\]$/.exec(value);
    if (attribute) {
      return attribute[2] === undefined ? this.hasAttribute(attribute[1]) : this.getAttribute(attribute[1]) === attribute[2];
    }
    if (/^[a-z]+$/i.test(value)) return this.tagName === value.toUpperCase();
    throw new Error(`Fake DOM selector not implemented: ${selector}`);
  }
  querySelectorAll(selector) {
    const matches = [];
    const visit = (element) => {
      for (const child of element.children) {
        if (child.nodeType !== 1) continue;
        if (child._matches(selector)) matches.push(child);
        visit(child);
      }
    };
    visit(this);
    return matches;
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
}

export class FakeDocument {
  constructor() {
    this.children = [];
    this.title = '';
  }
  createElement(tagName) { return new FakeElement(this, tagName); }
  createTextNode(text) { return new FakeText(text); }
  append(...nodes) {
    for (const node of nodes) {
      node.parentElement = this;
      this.children.push(node);
    }
  }
  querySelectorAll(selector) {
    const matches = [];
    for (const root of this.children) {
      if (root.nodeType !== 1) continue;
      if (root._matches(selector)) matches.push(root);
      matches.push(...root.querySelectorAll(selector));
    }
    return matches;
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  getElementById(id) {
    for (const root of this.children) {
      if (root.nodeType !== 1) continue;
      if (root.id === id) return root;
      const found = root.querySelector(`#${id}`);
      if (found) return found;
    }
    return null;
  }
}

export function changeInput(element, value) {
  element.value = value;
  element.dispatchEvent(new Event('change', { bubbles: true }));
}
