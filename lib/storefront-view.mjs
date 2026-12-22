/** A published catalogue is authoritative, including when every product is hidden.
 * Only an unpublished catalogue may use the illustrative seed; keep its saved settings. */
export function storefrontCatalog(data, initial){
  return data.published || data.products.length ? data : {...data,products:initial.products};
}
