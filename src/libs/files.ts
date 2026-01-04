import { createSignal } from "solid-js"
import { creatEvent, runEvent } from "./events";
import { sleep } from "./times";

const cacheFileMap = new Map<String, any>();

function loadCacheValue(map: Map<String, any>, key: string, wait = 1, attempts = 1000) {
  return new Promise(async resolve => {
    for (let i=0; i<attempts; i++) {
      let value = map.get(key);
      if (value != undefined) {
        console.log(`load from cache ${key}`);
        resolve(value);
        return;
      }
      await sleep(wait);
    }
    resolve(null);
  });
}

export async function ReadFile(file: string, callback: Function, cache = true) {
  if (cache && cacheFileMap.has(file)) {
    callback(await loadCacheValue(cacheFileMap, file));
  }
  else {
    cacheFileMap.set(file, undefined);
    const type = file.split('.').pop();
    console.log(`readfile ${file}`);
    Neutralino.events.dispatch("readfile", { file: file, eventname: type, id: creatEvent(callback) });
  }
}

export function ReaDirectory(path: string, callback: Function) {
  console.log(`readdir ${path}`);
  Neutralino.events.dispatch("readdir", { path: path, eventname: "dir", id: creatEvent(callback) });
}

export function WriteFile(file: string, data: object) {
  console.log(`writefile ${file}`);
  cacheFileMap.delete(file);
  Neutralino.events.dispatch("writefile", { file: file, data: JSON.stringify(data)});
}

export function ReadDataFile(name: string, callback: Function, cache = true) {
  ReadFile(`${DATA_LOCATION}/${name}.json`, callback, cache);
}

export async function ReadTemplateAndDataFile(templateFile: string, dataFile: string, options = { timeout : 10000, cache : true }) {
    return new Promise((resolve, reject) => {
        setTimeout(() => reject(null), options.timeout);
        ReadDataFile(templateFile, (template: any) => {
            ReadDataFile(dataFile, (data: any) => {
                resolve({ template: template, data: data });
            }, options.cache);
        });
    })
}

export function WriteDataFile(name: string, data: object) {
  WriteFile(`${DATA_LOCATION}/${name}.json`, data);
}

Neutralino.events.on('json', (event: any) => {
    const {id, file, data} = event.detail;
    var jobj = JSON.parse(data);
    cacheFileMap.set(file, jobj);
    runEvent(id, jobj);
});

Neutralino.events.on('dir', (event: any) => {
    const {id, path, data} = event.detail;
    runEvent(id, data);
});