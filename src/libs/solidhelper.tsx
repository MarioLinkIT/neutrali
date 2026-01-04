
import { createResource, createSignal, ResourceReturn, Show } from "solid-js"

export function getData<T>(dataFile: string, loader: (file: string) => Promise<T>) {
    const rr = createResource(createSignal(dataFile)[0], async (file: string) => await loader(file));
    return { rr : rr, refetch: rr[1].refetch };
}

export function showData<T>(getter: { rr: ResourceReturn<T, unknown> }, callback: Function) {
    const [get] = getter.rr;
    return <>
        <Show
            when={get.loading}
            fallback={
            <Show
                when={get.error}
                fallback={callback(get() as any)}
            >
                <p>Error: {get.error}</p>
            </Show>
            }
        >
            <p>Loading...</p>
        </Show>
    </>
}
