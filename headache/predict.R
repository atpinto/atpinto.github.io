model <- readRDS('/model.rds')
f32 <- function(x) readBin(writeBin(as.numeric(x),raw(),size=4),what='numeric',n=length(x),size=4)
score_node <- function(node, x, rows) {
  if (!is.null(node$leaf)) return(rep(as.numeric(node$leaf),length(rows)))
  value <- x[rows,node$split]
  child_id <- ifelse(is.na(value),node$missing,ifelse(value < f32(node$split_condition),node$yes,node$no))
  out <- numeric(length(rows))
  for (child in node$children) {
    idx<-which(child_id == child$nodeid)
    if(length(idx)) out[idx]<-score_node(child,x,rows[idx])
  }
  out
}
predict_rows <- function(df) {
  mf<-model.frame(outcome3levels ~ . - 1,data=df,na.action=na.pass)
  x<-model.matrix(attr(mf,'terms'),data=mf,contrasts.arg=model$contrasts)
  if (!identical(colnames(x),model$columns)) stop('Predictor encoding does not match the fitted model')
  x[]<-f32(x)
  scores<-matrix(rep(model$base,each=nrow(x)),nrow=nrow(x),ncol=3)
  for (i in seq_along(model$trees)) {
    k<-(i-1)%%3+1
    scores[,k]<-f32(scores[,k]+score_node(model$trees[[i]],x,seq_len(nrow(x))))
  }
  scores<-exp(scores-apply(scores,1,max)); scores/rowSums(scores)
}
