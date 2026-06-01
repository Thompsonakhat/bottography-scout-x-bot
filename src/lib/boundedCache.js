export class BoundedIdCache {
  constructor(maxSize = 5000) {
    this.maxSize = maxSize;
    this.items = new Set();
  }

  has(id) {
    return this.items.has(String(id));
  }

  add(id) {
    const key = String(id);
    if (this.items.has(key)) return;
    this.items.add(key);
    while (this.items.size > this.maxSize) {
      const oldest = this.items.values().next().value;
      this.items.delete(oldest);
    }
  }
}
