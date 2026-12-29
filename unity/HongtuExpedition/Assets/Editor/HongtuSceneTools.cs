#if UNITY_EDITOR
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

namespace Sanguoverse.Hongtu.EditorTools
{
    public static class HongtuSceneTools
    {
        [MenuItem("Hongtu/Create 2.5D Showcase Scene")]
        private static void CreateShowcaseScene()
        {
            Directory.CreateDirectory("Assets/Scenes");
            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            var go = new GameObject("Hongtu Expedition · 2.5D Bridge");
            go.AddComponent<HongtuExpeditionView>();
            const string path = "Assets/Scenes/HongtuExpedition.unity";
            EditorSceneManager.SaveScene(scene, path);
            AssetDatabase.SaveAssets();
            Debug.Log("宏图远征: created " + path + " — press Play to build the 2.5D board from Resources/Hongtu.");
        }

        [MenuItem("Hongtu/Validate Workbook-derived JSON")]
        private static void ValidateData()
        {
            HongtuDataStore.Load();
            string message;
            bool ok = HongtuDataStore.Validate(out message);
            Debug.Log((ok ? "宏图远征 validation PASS: " : "宏图远征 validation FAIL: ") + message);
            EditorUtility.DisplayDialog("宏图远征 · Data Validation", (ok ? "PASS\n\n" : "FAIL\n\n") + message, "OK");
        }
    }
}
#endif
