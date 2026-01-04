import { ReaDirectory } from "@lib/files"
import { ReadTemplateAndDataFile, WriteDataFile } from "@lib/files"
import form, { getFormData } from "./form"
import { showData, getData } from "@lib/solidhelper"
import { createSignal, For, Show } from "solid-js";

export const [fileList, setFileList] = createSignal([]);
export const [file, setFile] = createSignal(undefined as string | undefined);
export const [list, setList] = createSignal([]);

function writeFile(file: string) {
  var data = getFormData();
  if (data) {
      WriteDataFile(file, data);
  }
}

function updater(dir: string, name: string) {
  return {
    get: () => getData(name, (file: string) => ReadTemplateAndDataFile(`blueprint/${dir.replace(/s$/,'')}`, `${dir}/${name}`)),
    save: () => writeFile(`${dir}/${name}`)
  };
}

export default (dir: string) => {
  ReaDirectory(`${DATA_LOCATION}/${dir}`, setFileList);
  return <>
    <div class="tabs">
      <input id="tab_overview" type="radio" name="tab" checked />
      <label for="tab_overview">{dir}</label>
      <div class="tab">
        <div class="table">
          <div class="row head"><div class="cell">Name</div><div class="cell">Path</div></div>
          <For each={fileList()}>
            {(file: any) => {
              const name = file.entry.split('.')[0];
              return (
                <div class="row link" onClick={() => { setFile(name); document.getElementById("tab_file")?.click(); }}><div class="cell capitalize">{name}</div><div class="cell">{file.path}</div></div>
              )
            }}
          </For>
        </div>
      </div>
      <Show when={file()}>
        <input id="tab_file" type="radio" name="tab" />
        <label for="tab_file">{dir.replace(/s$/,'')}</label>
        <div class="tab">
          {(() => {
            const u = updater(dir, file() || "");
            const g = u.get();
            return (<>
              <h1 class="grid2">
                <div>{file()}</div>
                <div class="right"><a class="icon-save space" onClick={u.save} /><a class="icon-load" onClick={g.refetch} /></div>
              </h1>
              <div id="file">{showData(g, (loaded: { template: any, data: any }) => form(loaded))}</div>
              <div class="buttonbar">
                <button onClick={u.save}><i class="icon-save space"></i>Save</button>
                <button onClick={() => { setFile(); document.getElementById("tab_overview")?.click(); }}><i class="icon-cancel space"></i>Cancel</button>
              </div>
            </>)
          })()}
        </div>
      </Show>
    </div>
  </>
}
