package com.visionstudio.app.ui.main

import androidx.annotation.StringRes
import androidx.fragment.app.Fragment
import androidx.fragment.app.FragmentActivity
import androidx.viewpager2.adapter.FragmentStateAdapter
import com.visionstudio.app.R
import com.visionstudio.app.ui.auth.AuthFragment
import com.visionstudio.app.ui.help.HelpFragment
import com.visionstudio.app.ui.ocr.OcrFragment
import com.visionstudio.app.ui.shader.ShaderFragment

class MainPagerAdapter(activity: FragmentActivity) : FragmentStateAdapter(activity) {

    enum class Page(@param:StringRes val title: Int) {
        OCR(R.string.tab_ocr),
        SHADER(R.string.tab_shader),
        ACCOUNT(R.string.tab_account),
        HELP(R.string.tab_help),
    }

    override fun getItemCount(): Int = Page.entries.size

    override fun createFragment(position: Int): Fragment = when (Page.entries[position]) {
        Page.OCR -> OcrFragment()
        Page.SHADER -> ShaderFragment()
        Page.ACCOUNT -> AuthFragment()
        Page.HELP -> HelpFragment()
    }
}
