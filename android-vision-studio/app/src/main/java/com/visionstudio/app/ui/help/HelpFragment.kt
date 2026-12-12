package com.visionstudio.app.ui.help

import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.core.view.isVisible
import androidx.fragment.app.Fragment
import androidx.webkit.WebViewAssetLoader
import com.visionstudio.app.databinding.FragmentHelpBinding

/**
 * Local help page served by androidx.webkit's WebViewAssetLoader from assets/help/.
 * File access stays disabled; content loads from a virtual https origin instead.
 *
 * The WebView is created lazily in onResume. ViewPager2 builds neighbouring pages ahead of
 * time, and the first WebView in a process loads Chromium on the main thread, which can take
 * seconds on slow devices. Creating it while the user is on another tab caused an ANR.
 * FragmentStateAdapter only resumes the page that is on screen, so onResume is the moment
 * the user actually opens Help.
 */
class HelpFragment : Fragment() {

    private var _binding: FragmentHelpBinding? = null
    private val binding get() = _binding!!
    private var webView: WebView? = null

    override fun onCreateView(inflater: LayoutInflater, container: ViewGroup?, savedInstanceState: Bundle?): View {
        _binding = FragmentHelpBinding.inflate(inflater, container, false)
        return binding.root
    }

    override fun onResume() {
        super.onResume()
        if (webView == null) {
            // Post so the tab switch draws the spinner first.
            binding.root.post { if (_binding != null && webView == null) createWebView() }
        }
    }

    private fun createWebView() {
        val loader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(requireContext()))
            .build()

        val web = WebView(requireContext()).apply {
            settings.javaScriptEnabled = false
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                    loader.shouldInterceptRequest(request.url)

                // Keep navigation inside the app's own origin.
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
                    request.url.host != WebViewAssetLoader.DEFAULT_DOMAIN

                override fun onPageFinished(view: WebView, url: String) {
                    _binding?.progress?.isVisible = false
                }
            }
        }
        binding.webContainer.addView(
            web, 0,
            ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT),
        )
        web.loadUrl("https://${WebViewAssetLoader.DEFAULT_DOMAIN}/assets/help/index.html")
        webView = web
    }

    override fun onDestroyView() {
        webView?.let {
            binding.webContainer.removeView(it)
            it.destroy()
        }
        webView = null
        _binding = null
        super.onDestroyView()
    }
}
