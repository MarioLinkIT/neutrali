
export function setText(id: string, value: string) {
    var node = document.getElementById(id);
    if (node) {
      node.innerHTML = value;
    }
}

export function setSingleChild(id: string, child: () => HTMLElement) {
    var node = document.getElementById(id);
    if (node) {
      removeAllChildren(node);
      node.appendChild(child());
    }
}

export function queryNode(query: string) {
  return document.querySelectorAll(query) as any as HTMLCollectionOf<HTMLElement>;
}

export function removeAllChildren(parents: HTMLElement | HTMLCollectionOf<HTMLElement>) {
  if (Array.isArray(parents)) {
    for (const parent of parents) {
      while (parent.lastChild) parent.lastChild.remove();
    }
  }
  else {
    const parent = parents as HTMLElement;
    while (parent.lastChild) parent.lastChild.remove();
  }
}

export function addNodes(parents: HTMLCollectionOf<HTMLElement>, nodes: HTMLElement | Array<HTMLElement | Array<HTMLElement>>) {
  for (const parent of parents) {
    if (Array.isArray(nodes)) {
      for (const node of nodes) {
        if (Array.isArray(node)) {
          for (const childNode of (node as Array<HTMLElement>)) {
            parent.appendChild(childNode);
          }
        } else {
          parent.appendChild(node);
        }
      }
    } else {
      parent.appendChild(nodes);
    }
  }
}
