// Ingresso del pacchetto per il browser (vedi LEGGIMI): quello che serve a preparare un modello caricato da un giocatore
export { WebIO, Document } from '@gltf-transform/core';
export { EXTMeshoptCompression, EXTTextureWebP, KHRMeshQuantization, KHRTextureTransform, KHRMaterialsEmissiveStrength } from '@gltf-transform/extensions';
export { ALL_EXTENSIONS } from '@gltf-transform/extensions';
export { prune, dedup, resample, weld, meshopt } from '@gltf-transform/functions';
export { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
