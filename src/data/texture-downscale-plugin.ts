import type * as THREE from 'three';

// Shrinks a tile's textures to at most `maxSize` px a side as it loads, before the tile renderer
// counts its memory (plugins' processTileModel runs before that).
//
// Why: PLATEAU 渋谷区 2025's textured LOD2 tiles carry 4096 px atlases, about 91 MB each on the
// GPU with mipmaps. Seven of them filled the desktop's 1 GB cache, so the finer tiles were refused
// and only the coarsest, ward-wide tile stayed on screen (2026-12-07). At 1024 px a tile takes
// about 6 MB.
export class TextureDownscalePlugin {

	name = 'TEXTURE_DOWNSCALE_PLUGIN';
	maxSize: number;

	constructor( { maxSize }: { maxSize: number } ) {

		this.maxSize = maxSize;

	}

	async processTileModel( scene: THREE.Object3D ) {

		const textures = new Set<THREE.Texture>();
		scene.traverse( obj => {

			const material = ( obj as THREE.Mesh ).material as THREE.Material & Record<string, unknown> | undefined;
			if ( ! material ) return;
			for ( const value of Object.values( material ) ) {

				if ( ( value as THREE.Texture | null )?.isTexture ) textures.add( value as THREE.Texture );

			}

		} );

		await Promise.all( [ ...textures ].map( t => this.shrink( t ) ) );

	}

	async shrink( texture: THREE.Texture ) {

		const image = texture.image as ( ImageBitmap | HTMLImageElement | HTMLCanvasElement ) & { width: number, height: number } | null;
		if ( ! image || ! image.width || ! image.height ) return;
		const scale = this.maxSize / Math.max( image.width, image.height );
		if ( scale >= 1 ) return;

		const resized = await createImageBitmap( image, {
			resizeWidth: Math.max( 1, Math.round( image.width * scale ) ),
			resizeHeight: Math.max( 1, Math.round( image.height * scale ) ),
			resizeQuality: 'high',
		} );
		if ( 'close' in image ) image.close(); // free the full-size bitmap
		texture.image = resized;
		texture.needsUpdate = true;

	}

}
