FROM scratch
COPY --chmod=0555 serve /serve
USER 65532:65532
EXPOSE 8080
ENTRYPOINT ["/serve"]
