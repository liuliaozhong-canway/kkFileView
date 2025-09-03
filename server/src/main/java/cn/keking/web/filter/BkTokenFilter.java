package cn.keking.web.filter;

import cn.keking.config.ConfigConstants;
import org.springframework.context.annotation.Configuration;

import javax.servlet.*;
import javax.servlet.http.Cookie;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpServletResponse;
import java.io.IOException;

/**
 * token校验
 */
@Configuration
public class BkTokenFilter implements Filter {

    @Override
    public void doFilter(ServletRequest request, ServletResponse response, FilterChain chain) throws IOException, ServletException {
        if (!ConfigConstants.getAuthCheckTokenEnabled()) {
            chain.doFilter(request, response); // 如果未启用校验，直接放行
            return;
        }

        HttpServletRequest httpRequest = (HttpServletRequest) request;
        HttpServletResponse httpResponse = (HttpServletResponse) response;

        boolean hasBkToken = false;

        // 检查请求中的 Cookie 是否包含 bk_token
        Cookie[] cookies = httpRequest.getCookies();
        if (cookies != null) {
            for (Cookie cookie : cookies) {
                if ("bk_token".equals(cookie.getName())) {
                    hasBkToken = true;
                    break;
                }
            }
        }

        if (!hasBkToken) {
            httpResponse.setStatus(HttpServletResponse.SC_FORBIDDEN); // 返回 403 禁止访问
            httpResponse.getWriter().write("Access denied");
            return;
        }

        chain.doFilter(request, response); // 如果校验通过，继续处理请求
    }
}