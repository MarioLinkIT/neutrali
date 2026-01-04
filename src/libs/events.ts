import { time } from "./times"

export function onLoad(func: Function) { return () => setTimeout(func, 1); }

const eventMap = new Map<String, Function>();

export function creatEvent(callback: Function) {
    const id = time();
    eventMap.set(id, callback);
    return id;
}

export function getEvent(id: string) {
    return eventMap.get(id);
}

export function runEvent<T>(id: string, data: T) {
    const func = eventMap.get(id);
    if (func) func(data);
    eventMap.delete(id);
}