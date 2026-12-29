#if UNITY_EDITOR
using UnityEditor;
using UnityEngine;

namespace Sanguoverse.Hongtu.EditorTools
{
    /// <summary>
    /// PNGs under Resources/Hongtu are pixel art: import them as crisp un-mipped Sprites
    /// at 64 pixels per unit. This runs automatically on first import; the menu item
    /// force-reimports the set after manual changes.
    /// </summary>
    public class HongtuArtPostprocessor : AssetPostprocessor
    {
        private void OnPreprocessTexture()
        {
            string p = assetPath.Replace('\\', '/');
            if (!p.Contains("/Resources/Hongtu/")) return;
            var ti = (TextureImporter)assetImporter;
            ti.textureType = TextureImporterType.Sprite;
            ti.spriteImportMode = SpriteImportMode.Single;
            ti.spritePixelsPerUnit = 64f;
            ti.filterMode = FilterMode.Point;
            ti.textureCompression = TextureImporterCompression.Uncompressed;
            ti.mipmapEnabled = false;
            ti.alphaIsTransparency = true;
            ti.isReadable = false;
        }

        [MenuItem("Hongtu/Reimport Pixel Art")]
        private static void ReimportPixelArt()
        {
            AssetDatabase.ImportAsset("Assets/Resources/Hongtu", ImportAssetOptions.ImportRecursive | ImportAssetOptions.ForceUpdate);
            Debug.Log("宏图远征: reimported Resources/Hongtu pixel art (Sprite, Point, PPU 64).");
        }
    }
}
#endif
