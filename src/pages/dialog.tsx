import { createSignal } from "solid-js"

function remove(e: Event) {
    const node = (e?.target as HTMLElement)?.parentNode?.parentNode?.parentNode as HTMLElement;
    node.parentNode?.removeChild(node);
    document.getElementById("main")?.classList.remove("blur");
}

function submit(callback: () => void = () => {}) {
    return (e: Event) => {
        remove(e); 
        callback();
    };
}

const defaultInfo = () => ({} as {
    title?: string,
    msg: string,
    submit?: string,
    cancel?: string,
    submitHighlight?: boolean,
    cancelHighlight?: boolean,
    callback?: () => void,
});

export const [dialogInfo, setDialogInfo] = createSignal(defaultInfo());
export const resetDialog = () => setDialogInfo(defaultInfo());

export default () => {
    return dialogInfo().msg && (
        <div class="dialog-container">
            <dialog>
                <div class="title">{dialogInfo().title || "Confirm"}</div>
                <div class="description">{dialogInfo().msg}</div>
                <div class="buttonbar">
                    <button classList={{ highlight: dialogInfo().submitHighlight ? true : false }} onClick={submit(dialogInfo().callback)}>{dialogInfo().submit || "OK"}</button>
                    <button classList={{ highlight: dialogInfo().cancelHighlight ? true : false }} onClick={resetDialog}>{dialogInfo().cancel || "Cancel"}</button>
                </div>
            </dialog>
        </div>)
}