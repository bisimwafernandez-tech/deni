package cd.carnetdettes;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/**
 * Cette activité n'est qu'une "fenêtre" qui affiche l'application web
 * (dossier app/src/main/assets/www). Toute la logique est dans les fichiers .js.
 * Aucune permission, aucun accès internet : les données restent sur le téléphone.
 */
public class MainActivity extends Activity {

    private static final String PAGE_ACCUEIL = "file:///android_asset/www/index.html";
    private static final String PREFIXE_LOCAL = "file:///android_asset/";

    private WebView webView;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        webView = new WebView(this);
        setContentView(webView);

        WebSettings reglages = webView.getSettings();
        reglages.setJavaScriptEnabled(true);          // nécessaire : l'application est en JavaScript
        reglages.setDomStorageEnabled(true);          // nécessaire : localStorage (sauvegarde des dettes)
        reglages.setAllowFileAccess(false);           // n'autorise pas la lecture d'autres fichiers (les assets restent accessibles)
        reglages.setAllowContentAccess(false);
        reglages.setAllowFileAccessFromFileURLs(false);
        reglages.setAllowUniversalAccessFromFileURLs(false);

        webView.addJavascriptInterface(new Pont(), "AndroidBridge");
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView vue, WebResourceRequest requete) {
                Uri adresse = requete.getUrl();
                if (adresse.toString().startsWith(PREFIXE_LOCAL)) {
                    return false; // nos propres pages : on les garde dans l'application
                }
                String schema = adresse.getScheme();
                // Rappels : SMS ou WhatsApp (https://wa.me). Tout le reste est ignoré.
                if ("sms".equals(schema) || "https".equals(schema)) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, adresse));
                    } catch (ActivityNotFoundException e) {
                        // pas d'application pour ouvrir ce lien : on ne fait rien
                    }
                }
                return true;
            }
        });

        if (savedInstanceState == null) {
            webView.loadUrl(PAGE_ACCUEIL);
        } else {
            webView.restoreState(savedInstanceState);
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle etat) {
        super.onSaveInstanceState(etat);
        webView.saveState(etat);
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
        }
        super.onDestroy();
    }

    /** Fonctions que le JavaScript peut appeler (window.AndroidBridge.partager(...)). */
    private class Pont {
        @JavascriptInterface
        public void partager(final String titre, final String texte) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    Intent envoi = new Intent(Intent.ACTION_SEND);
                    envoi.setType("text/plain");
                    envoi.putExtra(Intent.EXTRA_SUBJECT, titre);
                    envoi.putExtra(Intent.EXTRA_TEXT, texte);
                    startActivity(Intent.createChooser(envoi, titre));
                }
            });
        }
    }
}
