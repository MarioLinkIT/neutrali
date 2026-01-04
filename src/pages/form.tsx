import { queryNode } from "@lib/nodes"
import { ReadFile } from "@lib/files"
import { showData, getData } from "@lib/solidhelper"
import { setDialogInfo } from "@page/dialog"
import { Switch, Match, createSignal, For, children, Show } from "solid-js"
import { setAttribute } from "solid-js/web"

async function loadFile(file: string) {
    return new Promise((resolve, reject) => {
        setTimeout(() => reject(null), 10000);
        ReadFile(`${DATA_LOCATION}/blueprint/${file}`, (data: any) => {
          resolve(data);
        });
    })
}

function createField(template: any, name: string, selected: any) {

  const hasFile = template.file !== undefined;
  
  if (template.file) {
    const getter = getData(template.file, loadFile);
    showData(getter, (data: any) => setOptions(data ? Object.entries(data) : []));
  }

  const [list, setList] = createSignal(Object.values(selected || {}));
  const [options, setOptions] = createSignal(["", "" as any]);

  const addEntry = () => {
    var newLine = {} as any;
    for (const [key, value] of options()) {
      newLine[`${key}`] = ["string","number","boolean"].includes(typeof value) ? value : value.value;
    }
    setList([newLine, ...list()]);
  };
  const deleteEntry = (index: number) => {
    setDialogInfo({
      msg: "Do you really want to remove this entry?",
      submit: "Yes",
      cancel: "No",
      cancelHighlight: true,
      callback: () => {
        console.log();
        const oldlist = Object.values(list() || {});
        var newlist = [];
        for (let i=0; i<oldlist.length; i++) {
          if(i !== index) newlist.push(oldlist[i]);
        }
        setList(newlist);
      }
    })
  }

  const whiteList: String[] = `${selected}`.split(",") ?? [];
  const type = template.type || 'input';
  const placeholder = `Type in ${name}`;
  const fieldValue = selected || template.value;

  return <div class={template.class||""}>
    <Show when={template.label === undefined ? true : template.label}>
      <label>{name}</label>
    </Show>
    <Switch>
      <Match when={type == "input"}>
          <input data-type="input" data-field={name} name={name} placeholder={placeholder} value={fieldValue || ""} />
      </Match>
      <Match when={type == "textarea"}>
          <textarea data-type="textarea" data-field={name} placeholder={placeholder} name={name}>{fieldValue || ""}</textarea>
      </Match>
      <Match when={type == "select"}>
          <select data-type="select" data-field={name} name={name}>
            <For each={options()}>
              {([key, value]) => (
                  <option data-type="option" value={`${value}`} selected={fieldValue == value}>{key}</option>
              )}
            </For>
          </select>
      </Match>
      <Match when={type == "checkbox" && !hasFile}>
          <input data-type="checkbox" data-field={name} type="checkbox" name={name} value={fieldValue || false} />
      </Match>
      <Match when={type == "checkbox" && hasFile}>
          <div class="group" data-field={name} data-value={fieldValue}>
            <For each={options()}>
              {([key, value]) => (
                  <div class="group"><input type="checkbox" name={key} checked={whiteList.includes(`${value}`)} /><label>{key}</label></div>
              )}
            </For>
          </div>
      </Match>
      <Match when={type == "radio"}>
          <div class="group" data-field={name} data-value={fieldValue}>
            <For each={options()}>
              {([key, value]) => (
                  <div class="group"><input type="radio" name={name} checked={fieldValue == value} /><label>{key}</label></div>
              )}
            </For>
          </div>
      </Match>
      <Match when={type == "list"}>
        <div data-field={name}>
          <a class="icon-undo space" /><a class="icon-add" onClick={addEntry} />
          <div class="grid3" data-field={`${name}_list`}>
              <For each={list()}>
                {(value, index) => (<>
                  <div class="nowrap">
                    <a class="icon-move space" />
                    <a class="icon-edit space" />
                  </div>
                  <div>
                    <For each={options()}>
                      {([key]) => (
                          <span class="space">{(value as any)[key]}</span>
                      )}
                    </For>
                  </div>
                  <div>
                    <a class="icon-delete space" onClick={() => deleteEntry(index())} />
                  </div>
                </>)}
              </For>
          </div>
        </div>
      </Match>
      <Match when={type == "table"}>
        <div data-field={name}>
          <div class="table" data-field={`${name}_table`}>
            <div class="row head" data-field={`${name}_table_rowhead`}>
              <div class="cell center"><a class="icon-undo space" /><a class="icon-add" onClick={addEntry} /></div>
              <For each={options()}>
                {([key, value]) => (
                    <div class="cell">{key}</div>
                )}
              </For>
            </div>
              <For each={list()}>
                {(value, index) => (
                    <div class="row">
                      <div class="cell nowrap">
                        <a class="icon-move" />
                        <a class="icon-edit" />
                        <a class="icon-delete" onClick={() => deleteEntry(index())} />
                      </div>
                      <For each={options()}>
                        {([key,tpl]) => {
                            if (tpl.label === undefined) tpl.label = false;
                            return (<div class="cell">{createField(tpl, key, (value as any)[key])}</div>);
                        }}
                      </For>
                    </div>
                )}
              </For>
          </div>
        </div>
      </Match>
    </Switch>
 </div>;
}

export function getFormData() {
  var node = queryNode(`[data-type="form"]`).item(0);
  if (node) {
      var prev_data = node.getAttribute("data") as any;
      if (!prev_data || Object.keys(prev_data).length == 0) return;
      var inputs = node.querySelectorAll('[data-type="input"]') as any as HTMLCollectionOf<HTMLInputElement>;
      var data = Object.assign({}, JSON.parse(prev_data)) as any;
      for (const input of inputs) {
          var key = input.getAttribute("name") as string;
          var value = input.value;
          if (key) data[key] = value;
          else console.log(JSON.stringify(input));
      }
      return data;
  }
  return null;
}

function createFields(templates: any, data: any) {
  const map = {} as any;
  for (const key of Object.keys(templates)) {
    let groupKeys = (templates[key] as any)?.parent;
    let currentMap = map;
    if (key !== 'root') {
      groupKeys = groupKeys ? `root.${groupKeys}` : 'root';
      for (const groupKey of groupKeys.split('.')) {
        if (!currentMap[groupKey]) currentMap[groupKey] = {};
        currentMap = currentMap[groupKey];
      }
    }
    currentMap[key] = {};
  }
  return createElement('root', map, templates, data);
}

function createElement(key: string, map: any, templates: any, data: any) {
  const template = templates[key] || {};
  const element = document.createElement(template.domType || 'div') as HTMLElement;
  
  setAttribute(element, "data-key", key);
  if (template.id) setAttribute(element, "id", template.id);
  
  const classList = (template?.class?.split(" ") || []) as string[];
  classList.forEach((clazz: string)=> element.classList.add(clazz));

  for(const [key, field] of Object.entries(map || {}) as any[]) {
    let node = null;
    const tpl = templates[key] || {};
    if (!tpl || !tpl.type) node = createElement(key, field, templates, data);
    else node = createField(tpl, key, data[key]);
    element.appendChild(node as HTMLElement);
  }
  
  return element;
}

export default (loaded: { template: any, data: any }) => {
  return <>
      <div data-type="form" data-json={JSON.stringify(loaded.data)}>
        {createFields(loaded.template, loaded.data)}
      </div>
    </>
}
